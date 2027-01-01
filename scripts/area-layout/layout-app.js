import { SceneSpaceApp } from "../ui/scene-space.js";
import { refreshToolbar } from "../toolbar/toolbar.js";
import { clamp } from "./clean.js";
import { MAX_DECKS, MAX_ROOMS, addDeck, addTo, changeIn, draggedRect, isOnDeck, linksOf, normalizeLayout, removeDeck, removeFrom, roomAt, showRooms, squaresOf, toggleLink } from "./layout-core.js";
import { LINES, MAX_TYPES, PASSAGES, roomTypeOf, linkTypeOf } from "./layout-types.js";
import { pointerInBox, pointerOnPlan, projectPointer } from "./box-view.js";
import { CoveredScene } from "./covered-scene.js";
import { drawDots, laserCursor } from "./laser-dots.js";
import { boxSvg, elsewhereHtml, planSvg } from "./layout-svg.js";
import { LaserSender, initLaser, mayShow, pointersOn } from "./laser.js";
import { createLayout, isLayout, layouts, readLayout, saveLayout } from "./layout-store.js";
import { fitPlan, movePlan, planViewBox, zoomPlan } from "./plan-view.js";
import { initPlacing, pickPlace, placedRooms, removePlacedRoom } from "./place-room.js";
import { initShowPlayers, showPlayers } from "./show-players.js";

const MODULE_ID = "ffg-azecraft-addon";
const TEMPLATE = `modules/${MODULE_ID}/templates/area-layout/area-layout.hbs`;
const UNDO_MAX = 50;
const BOX_VIEW = { yaw: 0.6, pitch: 0.65, spread: 1.6, zoom: 1, offset: [0, 0] };
const TILT = { min: 0.15, max: Math.PI / 2 };
const BOX_ZOOM = { min: 0.6, max: 8 };
const WHEEL_STEP = 1.15;
const BUTTON_STEP = 1.4;
const CLICK_SLACK = 4;
const LEFT_BUTTON = 0;
const BUSY_FOR = 400;

const TABS = [
    { id: "plan", label: "Plan", icon: "fa-solid fa-map" },
    { id: "box", label: "3D View", icon: "fa-solid fa-cube" },
    { id: "setup", label: "Layout Setup", icon: "fa-solid fa-sliders", gmOnly: true }
];

const NEW_TYPES = {
    types: { label: "New room type", color: "#72d4ff" },
    linkTypes: { label: "New connection type", color: "#72d4ff", line: "solid", passage: "door" }
};

const count = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;
const options = (entries, chosen) => entries.map(([value, label]) => ({ value, label, selected: value === chosen }));
const typeOptions = (types, chosen) => options([...(types.some(type => type.id === chosen) ? [] : [[chosen, "No type"]]), ...types.map(type => [type.id, type.label])], chosen);
const newId = () => foundry.utils.randomID();
const confirm = (title, content) => foundry.applications.api.DialogV2.confirm({ window: { title }, content: `<p>${content}</p>`, rejectClose: false });

function svgPoint(svg, { clientX, clientY }) {
    const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM().inverse());
    return { x, y };
}

export class AreaLayoutApp extends SceneSpaceApp {
    static DEFAULT_OPTIONS = {
        id: "azecraft-area-layout",
        classes: ["azecraft-area-layout"],
        window: { title: "Area Layouts", icon: "fa-solid fa-cubes" },
        actions: {
            newLayout: AreaLayoutApp.#onNewLayout,
            deleteLayout: AreaLayoutApp.#onDeleteLayout,
            importLayout: AreaLayoutApp.#onImport,
            exportLayout: AreaLayoutApp.#onExport,
            undo: AreaLayoutApp.#onUndo,
            toggleEditing: AreaLayoutApp.#onToggleEditing,
            showTab: AreaLayoutApp.#onShowTab,
            pickTool: AreaLayoutApp.#onPickTool,
            zoom: AreaLayoutApp.#onZoom,
            fitView: AreaLayoutApp.#onFitView,
            showDeck: AreaLayoutApp.#onShowDeck,
            addDeck: AreaLayoutApp.#onAddDeck,
            removeDeck: AreaLayoutApp.#onRemoveDeck,
            toggleShown: AreaLayoutApp.#onToggleShown,
            showAll: AreaLayoutApp.#onShowAll,
            hideAll: AreaLayoutApp.#onHideAll,
            toggleLinking: AreaLayoutApp.#onToggleLinking,
            selectRoom: AreaLayoutApp.#onSelectRoom,
            remove: AreaLayoutApp.#onRemove,
            placeRoom: AreaLayoutApp.#onPlaceRoom,
            unplaceRoom: AreaLayoutApp.#onUnplaceRoom,
            addType: AreaLayoutApp.#onAddType,
            toggleLayoutShown: AreaLayoutApp.#onToggleLayoutShown,
            showPlayers: AreaLayoutApp.#onShowPlayers
        }
    };

    static PARTS = { body: { template: TEMPLATE, scrollable: [".azal-side", ".azal-setup"] } };

    entryId = null;
    layout = null;
    tab = "plan";
    tool = "move";
    editing = false;
    deck = 0;
    selected = null;
    linking = false;
    planView = null;
    boxView = { ...BOX_VIEW, hidden: new Set() };
    draft = null;
    #undo = [];
    #saving = Promise.resolve();
    #unsaved = 0;
    #released = Promise.resolve();
    #laser = new LaserSender();
    #viewBox = [0, 0, 1, 1];
    #busyUntil = 0;
    #resized = new ResizeObserver(() => { if (this.#measure()) this.#draw(); });
    #coveredScene = new CoveredScene({
        isCovered: () => this.rendered && !this.minimized && this.element.ownerDocument === document,
        isBusy: () => performance.now() < this.#busyUntil || pointersOn(this.entryId).length > 0
    });
    screen = { width: 1, height: 1 };

    get entry() {
        return game.journal.get(this.entryId) ?? null;
    }

    get activeTool() {
        return this.tool === "rooms" && !(this.editing && this.tab === "plan") ? "move" : this.tool;
    }

    get #svg() {
        return this.element?.querySelector("[data-azal-view]") ?? null;
    }

    get #room() {
        return this.layout?.rooms.find(room => room.id === this.selected);
    }

    open(entry) {
        this.#laser.stop();
        this.entryId = entry?.id ?? null;
        this.#undo = [];
        this.deck = 0;
        this.selected = null;
        this.linking = false;
        this.boxView = { ...BOX_VIEW, hidden: new Set() };
        this.#adopt(entry ? readLayout(entry) : null);
        this.planView = this.layout && fitPlan(this.layout);
    }

    #adopt(layout) {
        this.layout = layout;
        if (!layout) return;
        if (!layout.decks[this.deck] || layout.decks[this.deck].unseen) this.deck = Math.max(0, layout.decks.findLastIndex((deck, index) => !deck.unseen && index <= this.deck));
        if (layout.decks[this.deck].unseen) this.deck = Math.max(0, layout.decks.findIndex(deck => !deck.unseen));
        if (!this.#room) this.selected = null;
    }

    async _prepareContext() {
        const all = layouts();
        if (!all.some(entry => entry.id === this.entryId)) this.open(all[0]);
        const { isGM } = game.user;
        const { layout, activeTool, tab } = this;
        const tools = [
            { id: "move", label: tab === "plan" ? "Pan" : "Turn", icon: tab === "plan" ? "fa-solid fa-hand" : "fa-solid fa-rotate" },
            { id: "laser", label: "Laser pointer", icon: "fa-solid fa-location-crosshairs" },
            ...(this.editing && tab === "plan" ? [{ id: "rooms", label: "Room placement", icon: "fa-solid fa-vector-square" }] : [])
        ];
        return {
            isGM,
            layout,
            layouts: options(all.map(entry => [entry.id, isGM && !readLayout(entry).shown ? `${entry.name} (hidden)` : entry.name]), this.entryId),
            editing: this.editing && isGM,
            canUndo: this.#undo.length > 0,
            tabs: TABS.filter(({ gmOnly }) => isGM || !gmOnly).map(t => ({ ...t, active: t.id === tab })),
            setup: tab === "setup" && layout ? this.#setupContext() : null,
            onPlan: tab === "plan",
            onBox: tab === "box",
            tools: tools.map(t => ({ ...t, active: t.id === activeTool })),
            tool: activeTool,
            hint: this.#hint(),
            spread: this.boxView.spread,
            decks: layout?.decks.map((deck, index) => ({ ...deck, index, active: index === this.deck, drawn: !this.boxView.hidden.has(index) })).filter(deck => !deck.unseen).reverse(),
            linking: this.linking,
            room: this.#roomContext(),
            shownCount: layout?.rooms.filter(room => room.shown).length,
            roomCount: layout?.rooms.length
        };
    }

    #setupContext() {
        const { decks, types, linkTypes, rooms, links } = this.layout;
        const roomsWhere = test => count(rooms.filter(test).length, "room");
        return {
            decks: decks.map((deck, index) => ({ ...deck, index, uses: roomsWhere(room => room.deck === index) })).reverse(),
            manyDecks: decks.length > 1,
            canAddDeck: decks.length < MAX_DECKS,
            types: types.map(type => ({ ...type, uses: roomsWhere(room => room.type === type.id) })),
            canAddType: types.length < MAX_TYPES,
            linkTypes: linkTypes.map(type => ({
                ...type,
                uses: count(links.filter(link => link.kind === type.id).length, "connection"),
                lines: options(Object.entries(LINES), type.line),
                passages: options(Object.entries(PASSAGES), type.passage)
            })),
            canAddLinkType: linkTypes.length < MAX_TYPES
        };
    }

    #hint() {
        if (this.linking) return "Click the room to connect to.";
        const { activeTool, tab } = this;
        if (!game.user.isGM && !this.layout?.rooms.length) return "The GM hasn't shown any rooms of this layout yet.";
        if (activeTool === "laser") return "Point at something: everyone looking at this layout sees your pointer.";
        if (activeTool === "rooms") return "Drag on empty space for a new room. Drag a room to move it, its corner to resize. Arrows move, Delete removes.";
        return tab === "plan" ? "Drag to move around, scroll to zoom, click a room to select it." : "Drag to turn, right-drag to move, scroll to zoom, click a room to select it.";
    }

    #roomContext() {
        const room = this.#room;
        if (!room) return null;
        const { layout } = this;
        return {
            ...room,
            typeLabel: roomTypeOf(layout, room).label,
            deckName: layout.decks[room.deck].name,
            maxSpan: layout.decks.length - room.deck,
            squares: squaresOf(room),
            types: typeOptions(layout.types, room.type),
            decks: options(layout.decks.map((deck, index) => [index, deck.name]), room.deck),
            links: linksOf(layout, room.id).map(link => ({
                id: link.id,
                otherId: link.other.id,
                name: link.other.name,
                kind: linkTypeOf(layout, link).label,
                kinds: typeOptions(layout.linkTypes, link.kind)
            })),
            placed: placedRooms(this.entryId).has(room.id)
        };
    }

    async _onFirstRender(context, renderOptions) {
        await super._onFirstRender(context, renderOptions);
        this.#coveredScene.start();
        this.element.addEventListener("pointerdown", () => {
            this.#released = new Promise(resolve => {
                for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, resolve, { once: true, capture: true });
            });
        }, { capture: true });
        this.element.addEventListener("change", event => this.#onChange(event));
        this.element.addEventListener("input", event => this.#onInput(event));
    }

    async _onRender(context, renderOptions) {
        await super._onRender(context, renderOptions);
        const svg = this.#svg;
        if (this.activeTool !== "laser" || !svg) this.#laser.stop();
        this.#resized.disconnect();
        if (!svg) return;
        this.#resized.observe(svg.parentElement);
        svg.style.setProperty("--laser", laserCursor(game.user.color.css));
        svg.addEventListener("pointerdown", event => this.#onPointerDown(event, svg));
        svg.addEventListener("pointermove", event => this.#onPoint(event, svg));
        svg.addEventListener("pointerleave", () => this.#laser.stop());
        svg.addEventListener("contextmenu", event => event.preventDefault());
        svg.addEventListener("keydown", event => this.#onKey(event));
        svg.addEventListener("wheel", event => {
            event.preventDefault();
            this.#zoom(event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP, svgPoint(svg, event));
        }, { passive: false });
        this.#measure();
        this.#draw();
    }

    #measure() {
        const { clientWidth, clientHeight } = this.#svg?.parentElement ?? {};
        if (!clientWidth || !clientHeight || (clientWidth === this.screen.width && clientHeight === this.screen.height)) return false;
        this.screen = { width: clientWidth, height: clientHeight };
        return true;
    }

    #keepBusy() {
        this.#busyUntil = performance.now() + BUSY_FOR;
    }

    _onClose(closeOptions) {
        this.#laser.stop();
        this.#resized.disconnect();
        this.#coveredScene.stop();
        super._onClose(closeOptions);
        refreshToolbar();
    }

    #draw() {
        const svg = this.#svg;
        if (!svg) return;
        const { viewBox, html } = this.tab === "plan" ? planSvg(this) : boxSvg(this);
        svg.innerHTML = html;
        this.#aim(viewBox);
    }

    #aim(viewBox) {
        this.#viewBox = viewBox.split(" ").map(Number);
        this.#svg.setAttribute("viewBox", viewBox);
        this.drawLasers({ glide: false });
    }

    #onScreen(pointer) {
        const { layout, boxView, screen } = this;
        const [left, top, width, height] = this.#viewBox;
        const [x, y] = this.tab === "plan" ? [pointer.x, pointer.y] : projectPointer(layout, boxView, pointer);
        const scale = Math.min(screen.width / width, screen.height / height);
        return {
            userId: pointer.userId,
            left: (x - left - width / 2) * scale + screen.width / 2,
            top: (y - top - height / 2) * scale + screen.height / 2
        };
    }

    drawLasers({ glide }) {
        if (!this.#svg) return;
        const others = pointersOn(this.entryId).filter(pointer => mayShow(this.layout, pointer));
        const here = others.filter(pointer => this.tab === "box" || pointer.deck === this.deck);
        drawDots(this.element.querySelector("[data-azal-lasers]"), here.map(pointer => this.#onScreen(pointer)), { glide });
        const elsewhere = this.element.querySelector("[data-azal-elsewhere]");
        const html = elsewhereHtml(others, this);
        if (elsewhere.dataset.html === html) return;
        elsewhere.dataset.html = html;
        elsewhere.innerHTML = html;
    }

    #zoom(factor, at) {
        this.#keepBusy();
        if (this.tab === "plan") this.planView = zoomPlan(this.planView, factor, at);
        else this.boxView.zoom = clamp(this.boxView.zoom * factor, BOX_ZOOM.min, BOX_ZOOM.max);
        this.#draw();
    }

    #change(layout, { from = this.layout } = {}) {
        this.#keep(layout, from);
        return this.render();
    }

    #keep(layout, from = this.layout) {
        if (JSON.stringify(layout) === JSON.stringify(from)) return;
        this.#undo.push(from);
        if (this.#undo.length > UNDO_MAX) this.#undo.shift();
        this.#save(layout);
    }

    #save(layout) {
        this.#adopt(layout);
        const { entry } = this;
        this.#unsaved++;
        this.#saving = this.#saving.then(() => saveLayout(entry, layout)).catch(error => {
            console.error("Azecraft | Area layout not saved", error);
            ui.notifications.error("The layout could not be saved.");
        }).finally(() => this.#unsaved--);
    }

    refresh(entry) {
        if (entry.id === this.entryId) {
            if (this.#unsaved) return;
            const stored = readLayout(entry);
            if (JSON.stringify(stored) === JSON.stringify(this.layout)) return;
            this.#undo = [];
            this.#adopt(stored);
        }
        this.render();
    }

    #select(roomId) {
        if (this.linking && this.selected && roomId && roomId !== this.selected) {
            this.linking = false;
            return this.#change(toggleLink(this.layout, this.selected, roomId, newId()));
        }
        this.linking = false;
        this.selected = roomId;
        const room = this.#room;
        if (room && !isOnDeck(room, this.deck)) this.deck = room.deck;
        return this.render();
    }

    #onPointerDown(event, svg) {
        event.preventDefault();
        svg.focus({ preventScroll: true });
        const { activeTool, tab } = this;
        const left = event.button === LEFT_BUTTON;
        if (left && activeTool === "laser") return;
        if (left && activeTool === "rooms" && !this.linking) return this.#dragRoom(event, svg);
        if (tab === "plan") return this.#panPlan(event, svg);
        return left ? this.#turnBox(event, svg) : this.#moveBox(event, svg);
    }

    #drag(svg, event, onMove) {
        const roomId = event.button === LEFT_BUTTON ? event.target.closest("[data-room]")?.dataset.room ?? null : undefined;
        let moved = false;
        this.#followPointer(svg, event, move => {
            const [dx, dy] = [move.clientX - event.clientX, move.clientY - event.clientY];
            moved ||= Math.hypot(dx, dy) >= CLICK_SLACK;
            if (!moved) return;
            onMove(dx, dy);
        }, completed => {
            if (completed && !moved && roomId !== undefined) this.#select(roomId);
        });
    }

    #panPlan(event, svg) {
        const start = this.planView;
        const scale = svg.getScreenCTM().a;
        this.#drag(svg, event, (dx, dy) => {
            this.planView = movePlan(start, -dx / scale, -dy / scale);
            this.#aim(planViewBox(this.planView));
        });
    }

    #moveBox(event, svg) {
        const [x, y] = this.boxView.offset;
        const [left, top, ...size] = this.#viewBox;
        const scale = svg.getScreenCTM().a;
        this.#drag(svg, event, (dx, dy) => {
            this.boxView.offset = [x - dx / scale, y - dy / scale];
            this.#aim([left - dx / scale, top - dy / scale, ...size].join(" "));
        });
    }

    #turnBox(event, svg) {
        const { yaw, pitch } = this.boxView;
        this.#drag(svg, event, (dx, dy) => {
            this.boxView.yaw = yaw - dx * 0.008;
            this.boxView.pitch = clamp(pitch + dy * 0.008, TILT.min, TILT.max);
            this.#draw();
        });
    }

    #dragRoom(event, svg) {
        const cellAt = point => {
            const { x, y } = svgPoint(svg, point);
            return { x: Math.floor(x), y: Math.floor(y) };
        };
        const roomId = event.target.closest("[data-room]")?.dataset.room ?? null;
        const resizing = Boolean(event.target.closest("[data-handle]"));
        const before = this.layout;
        const room = before.rooms.find(r => r.id === roomId);
        const start = cellAt(event);
        if (room) this.selected = roomId;
        let moved = false;

        this.#followPointer(svg, event, move => {
            const now = cellAt(move);
            if (now.x === start.x && now.y === start.y && !moved) return;
            moved = true;
            if (!room) this.draft = draggedRect(start, now);
            else if (resizing) this.layout = changeIn(before, "rooms", roomId, { w: Math.max(1, now.x - room.x + 1), h: Math.max(1, now.y - room.y + 1) });
            else this.layout = changeIn(before, "rooms", roomId, { x: room.x + now.x - start.x, y: room.y + now.y - start.y });
            this.#draw();
        }, completed => {
            const { draft } = this;
            this.draft = null;
            if (!completed) {
                this.layout = before;
                return this.render();
            }
            if (!moved) return this.#select(roomId);
            return draft ? this.#addRoom(draft) : this.#change(this.layout, { from: before });
        });
    }

    #followPointer(target, { pointerId }, onMove, onEnd) {
        const listening = new AbortController();
        const { signal } = listening;
        let latest = null;
        const moveOnce = () => {
            const event = latest;
            latest = null;
            if (event) onMove(event);
        };
        target.setPointerCapture(pointerId);
        target.addEventListener("pointermove", event => {
            if (!latest) requestAnimationFrame(moveOnce);
            latest = event;
        }, { signal });
        for (const type of ["pointerup", "pointercancel"]) {
            target.addEventListener(type, () => {
                listening.abort();
                moveOnce();
                onEnd(type === "pointerup");
            }, { signal });
        }
    }

    #onPoint(event, svg) {
        this.#keepBusy();
        if (this.activeTool !== "laser") return;
        const { target } = event;
        this.#laser.point(this.entryId, () => {
            const point = svgPoint(svg, event);
            const { layout, deck } = this;
            if (this.tab === "plan") return pointerOnPlan(layout, deck, point, roomAt(layout, deck, point));
            return pointerInBox(layout, this.boxView, {
                point: [point.x, point.y],
                roomId: target.closest("[data-room]")?.dataset.room,
                side: target.dataset.side,
                deck
            });
        });
    }

    #addRoom(rect) {
        if (this.layout.rooms.length >= MAX_ROOMS) return ui.notifications.warn(`A layout holds at most ${MAX_ROOMS} rooms.`);
        const id = newId();
        const room = { id, name: `Room ${this.layout.rooms.length + 1}`, type: this.layout.types[0]?.id, deck: this.deck, ...rect };
        this.#change(addTo(this.layout, "rooms", room));
        return this.#select(id);
    }

    #onKey(event) {
        const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const step = steps[event.key];
        if (!step && !["Delete", "Backspace", "Escape"].includes(event.key)) return;
        // Foundry's own keys would delete or move the tokens selected on the canvas.
        event.preventDefault();
        event.stopPropagation();
        const room = this.#room;
        if (!room) return;
        if (event.key === "Escape") return this.#select(null);
        if (this.activeTool !== "rooms") return;
        this.#change(step ? changeIn(this.layout, "rooms", room.id, { x: room.x + step[0], y: room.y + step[1] }) : removeFrom(this.layout, "rooms", room.id))
            .then(() => this.#svg?.focus({ preventScroll: true }));
    }

    #onInput({ target }) {
        if (target.name !== "spread") return;
        this.#keepBusy();
        this.boxView.spread = Number(target.value);
        this.#draw();
    }

    async #onChange({ target }) {
        const { name, value } = target;
        if (name === "layoutId") {
            await this.#saving;
            this.open(game.journal.get(value));
            return this.render();
        }
        if (name === "deckDrawn") {
            const index = Number(target.dataset.deck);
            if (target.checked) this.boxView.hidden.delete(index);
            else this.boxView.hidden.add(index);
            return this.#draw();
        }
        if (name === "deck") this.deck = Number(value);
        this.#keep(this.#edited(target));
        // Clicking a button ends the typing before it: redrawing between its mouse down and up would lose the click.
        if (!target.matches("select")) await this.#released;
        await new Promise(resolve => setTimeout(resolve));
        return this.render();
    }

    #edited({ name, value, dataset: { deckName, part, id, field, room } }) {
        const { layout } = this;
        if (name === "layoutName") return normalizeLayout({ ...layout, name: value });
        if (deckName) return normalizeLayout({ ...layout, decks: layout.decks.map((deck, i) => (i === Number(deckName) ? { name: value } : deck)) });
        if (part) return changeIn(layout, part, id, { [field]: value });
        return room === undefined ? layout : changeIn(layout, "rooms", this.selected, { [name]: value });
    }

    static async #onNewLayout() {
        this.open(await createLayout({ name: "New layout" }));
        Object.assign(this, { editing: true, tab: "plan", tool: "rooms" });
        this.render();
    }

    static async #onDeleteLayout() {
        const { entry } = this;
        if (!await confirm("Delete layout", `Delete <strong>${foundry.utils.escapeHTML(entry.name)}</strong>? This cannot be undone. Rooms already placed in scenes stay there.`)) return;
        await this.#saving;
        await entry.delete();
    }

    static async #onImport() {
        const text = await foundry.applications.api.DialogV2.prompt({
            window: { title: "Import layout", icon: "fa-solid fa-file-import" },
            content: '<p>Choose a layout file (.json) saved with Export. The layout and its rooms start hidden from players.</p><input type="file" name="file" accept=".json,application/json">',
            ok: { label: "Import", icon: "fa-solid fa-file-import", callback: (event, button) => button.form.elements.file.files[0]?.text() },
            rejectClose: false
        });
        if (!text) return;
        try {
            const raw = JSON.parse(text);
            if (!Array.isArray(raw?.rooms)) throw new Error("no rooms in the file");
            this.open(await createLayout(showRooms(normalizeLayout({ ...raw, shown: false }), false)));
            this.render();
        } catch (error) {
            ui.notifications.error(`That is not a layout file: ${error.message}`);
        }
    }

    static #onExport() {
        foundry.utils.saveDataToFile(JSON.stringify(this.layout, null, 2), "application/json", `${this.layout.name.slugify()}.json`);
    }

    static #onUndo() {
        const before = this.#undo.pop();
        if (!before) return;
        this.#save(before);
        this.render();
    }

    static #onToggleEditing() {
        this.editing = !this.editing;
        this.linking = false;
        this.render();
    }

    static #onShowTab(event, target) {
        this.tab = target.dataset.tab;
        this.#laser.stop();
        this.render();
    }

    static #onPickTool(event, target) {
        this.tool = target.dataset.tool;
        this.render();
    }

    static #onZoom(event, target) {
        this.#zoom(target.dataset.zoom === "in" ? BUTTON_STEP : 1 / BUTTON_STEP);
    }

    static #onFitView() {
        if (this.tab === "plan") this.planView = fitPlan(this.layout);
        else this.boxView = { ...BOX_VIEW, hidden: new Set() };
        this.render();
    }

    async present({ layout, tab, deck }) {
        this.open(game.journal.get(layout));
        this.tab = tab;
        if (this.layout?.decks[deck] && !this.layout.decks[deck].unseen) this.deck = deck;
        if (this.minimized) await this.maximize();
        await this.render({ force: true });
        refreshToolbar();
    }

    static #onShowDeck(event, target) {
        this.deck = Number(target.dataset.deck);
        const room = this.#room;
        if (room && !this.linking && !isOnDeck(room, this.deck)) this.selected = null;
        this.render();
    }

    static #onAddDeck() {
        const layout = addDeck(this.layout);
        this.#change(layout);
        this.deck = layout.decks.length - 1;
        this.selected = null;
    }

    static #onRemoveDeck(event, target) {
        const index = Number(target.dataset.deck);
        this.boxView.hidden = new Set();
        if (this.deck > index) this.deck--;
        this.#change(removeDeck(this.layout, index));
    }

    static #onToggleLayoutShown() {
        this.#change({ ...this.layout, shown: !this.layout.shown });
    }

    static async #onShowPlayers() {
        const { entryId, tab, deck } = this;
        this.#change({ ...this.layout, shown: true });
        await this.#saving;
        if (!readLayout(game.journal.get(entryId)).shown) return;
        showPlayers({ layout: entryId, tab, deck });
        const rooms = this.layout.rooms.some(room => room.shown) ? "" : " None of its rooms are shown yet, so they see an empty layout.";
        const players = game.users.filter(user => user.active && !user.isGM).length;
        ui.notifications.info(`${players ? `Opened for ${count(players, "player")}.` : "No players are connected, but they can open the layout now."}${rooms}`);
    }

    static #onToggleShown() {
        this.#change(changeIn(this.layout, "rooms", this.selected, { shown: !this.#room.shown }));
    }

    static async #onShowAll() {
        const hidden = this.layout.rooms.filter(room => !room.shown).length;
        if (await confirm("Show all rooms", `Show the ${hidden} hidden rooms to players?`)) this.#change(showRooms(this.layout, true));
    }

    static #onHideAll() {
        this.#change(showRooms(this.layout, false));
    }

    static #onToggleLinking() {
        this.linking = !this.linking;
        this.render();
    }

    static #onSelectRoom(event, target) {
        this.linking = false;
        this.#select(target.dataset.id);
    }

    static #onRemove(event, target) {
        const { part, id } = target.dataset;
        this.#change(removeFrom(this.layout, part, id));
    }

    static async #onPlaceRoom() {
        if (!canvas.scene) return ui.notifications.warn("Open a scene to place the room in.");
        const room = this.#room;
        await this.minimize();
        ui.notifications.info(`Click where "${room.name}" goes. It snaps to the doors of linked rooms; hold Shift to stop that. Right-click or Esc cancels.`);
        try {
            await pickPlace(this.layout, this.entryId, room.id);
        } catch (error) {
            ui.notifications.error(`The room could not be placed: ${error.message}`);
        } finally {
            await this.maximize();
            this.render();
        }
    }

    static async #onUnplaceRoom() {
        await removePlacedRoom(this.entryId, this.selected);
        this.render();
    }

    static #onAddType(event, target) {
        const { part } = target.dataset;
        this.#change(addTo(this.layout, part, { id: newId(), ...NEW_TYPES[part] }));
    }
}

export function initAreaLayout() {
    Hooks.once("setup", () => foundry.applications.handlebars.loadTemplates([TEMPLATE]));
    const app = () => foundry.applications.instances.get(AreaLayoutApp.DEFAULT_OPTIONS.id);
    initPlacing();
    initLaser(() => app()?.drawLasers({ glide: true }));
    initShowPlayers(view => (app() ?? new AreaLayoutApp()).present(view));
    Hooks.on("createJournalEntry", entry => { if (isLayout(entry)) app()?.render(); });
    Hooks.on("updateJournalEntry", entry => { if (isLayout(entry)) app()?.refresh(entry); });
    Hooks.on("deleteJournalEntry", entry => { if (isLayout(entry)) app()?.render(); });
    Hooks.on("canvasReady", () => app()?.render());
}
