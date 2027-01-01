import { SceneSpaceApp } from "../ui/scene-space.js";
import { refreshToolbar } from "../toolbar/toolbar.js";
import { LINK_KINDS, MAX_ROOMS, addDeck, changeRoom, clamp, draggedRect, isOnDeck, linksOf, normalizeLayout, removeDeck, removeRoom, roomAt, showRooms, squaresOf, toggleLink } from "./layout-core.js";
import { pointerInBox, pointerOnPlan } from "./box-view.js";
import { boxSvg, elsewhereHtml, laserSvg, planSvg } from "./layout-svg.js";
import { LaserSender, initLaser, mayShow, pointersOn } from "./laser.js";
import { createLayout, isLayout, layouts, readLayout, saveLayout } from "./layout-store.js";
import { fitPlan, movePlan, zoomPlan } from "./plan-view.js";
import { MAX_TYPES, addMissingTypes, changeTypes, registerRoomTypes, roomTypes, typeOf, typesIn } from "./room-types.js";
import { initPlacing, pickPlace, placedRooms, removePlacedRoom } from "./place-room.js";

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

const TABS = [
    { id: "plan", label: "Plan", icon: "fa-solid fa-map" },
    { id: "box", label: "3D View", icon: "fa-solid fa-cube" },
    { id: "types", label: "Room Types", icon: "fa-solid fa-palette", gmOnly: true }
];

const options = (entries, chosen) => entries.map(([value, label]) => ({ value, label, selected: value === chosen }));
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
            unlink: AreaLayoutApp.#onUnlink,
            removeRoom: AreaLayoutApp.#onRemoveRoom,
            placeRoom: AreaLayoutApp.#onPlaceRoom,
            unplaceRoom: AreaLayoutApp.#onUnplaceRoom,
            addType: AreaLayoutApp.#onAddType,
            removeType: AreaLayoutApp.#onRemoveType
        }
    };

    static PARTS = { body: { template: TEMPLATE, scrollable: [".azal-side", ".azal-types"] } };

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
    types = [];
    #undo = [];
    #saving = Promise.resolve();
    #unsaved = 0;
    #laser = new LaserSender();

    get entry() {
        return game.journal.get(this.entryId) ?? null;
    }

    get activeTool() {
        return this.tool === "rooms" && !(this.editing && this.tab === "plan") ? "move" : this.tool;
    }

    get #svg() {
        return this.element?.querySelector("[data-azal-view]") ?? null;
    }

    get screen() {
        const { width, height } = this.#svg.getBoundingClientRect();
        return { width: width || 1, height: height || 1 };
    }

    get viewBox() {
        return this.#svg.viewBox.baseVal;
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
        this.types = roomTypes();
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
            layouts: options(all.map(entry => [entry.id, entry.name]), this.entryId),
            editing: this.editing && isGM,
            canUndo: this.#undo.length > 0,
            tabs: TABS.filter(({ gmOnly }) => isGM || !gmOnly).map(t => ({ ...t, active: t.id === tab })),
            onTypes: tab === "types",
            onPlan: tab === "plan",
            onBox: tab === "box",
            tools: tools.map(t => ({ ...t, active: t.id === activeTool })),
            tool: activeTool,
            hint: this.#hint(),
            spread: this.boxView.spread,
            decks: layout?.decks.map((deck, index) => ({ ...deck, index, active: index === this.deck, drawn: !this.boxView.hidden.has(index) })).filter(deck => !deck.unseen).reverse(),
            manyDecks: layout?.decks.length > 1,
            linking: this.linking,
            room: this.#roomContext(),
            shownCount: layout?.rooms.filter(room => room.shown).length,
            roomCount: layout?.rooms.length,
            types: this.types,
            canAddType: this.types.length < MAX_TYPES
        };
    }

    #hint() {
        if (this.linking) return "Click the room to link to.";
        const { activeTool, tab } = this;
        if (activeTool === "laser") return "Point at something: everyone looking at this layout sees your pointer.";
        if (activeTool === "rooms") return "Drag on empty space for a new room. Drag a room to move it, its corner to resize. Arrows move, Delete removes.";
        return tab === "plan" ? "Drag to move around, scroll to zoom, click a room to select it." : "Drag to turn, right-drag to move, scroll to zoom, click a room to select it.";
    }

    #roomContext() {
        const room = this.#room;
        if (!room) return null;
        const { layout, types } = this;
        return {
            ...room,
            typeLabel: typeOf(types, room.type).label,
            deckName: layout.decks[room.deck].name,
            maxSpan: layout.decks.length - room.deck,
            squares: squaresOf(room),
            types: options([...(types.some(type => type.id === room.type) ? [] : [[room.type, "No type"]]), ...types.map(type => [type.id, type.label])], room.type),
            decks: options(layout.decks.map((deck, index) => [index, deck.name]), room.deck),
            links: linksOf(layout, room.id).map(link => ({
                id: link.id,
                otherId: link.other.id,
                name: link.other.name,
                kind: LINK_KINDS[link.kind].label,
                kinds: options(Object.entries(LINK_KINDS).map(([kind, { label }]) => [kind, label]), link.kind)
            })),
            placed: placedRooms(this.entryId).has(room.id)
        };
    }

    async _onFirstRender(context, renderOptions) {
        await super._onFirstRender(context, renderOptions);
        this.element.addEventListener("change", event => this.#onChange(event));
        this.element.addEventListener("input", event => this.#onInput(event));
    }

    async _onRender(context, renderOptions) {
        await super._onRender(context, renderOptions);
        const svg = this.#svg;
        if (this.activeTool !== "laser" || !svg) this.#laser.stop();
        if (!svg) return;
        svg.addEventListener("pointerdown", event => this.#onPointerDown(event, svg));
        svg.addEventListener("pointermove", event => this.#onPoint(event, svg));
        svg.addEventListener("pointerleave", () => {
            this.#laser.stop();
            this.drawLasers();
        });
        svg.addEventListener("contextmenu", event => event.preventDefault());
        svg.addEventListener("keydown", event => this.#onKey(event));
        svg.addEventListener("wheel", event => {
            event.preventDefault();
            this.#zoom(event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP, svgPoint(svg, event));
        }, { passive: false });
        this.#draw();
    }

    _onClose(closeOptions) {
        this.#laser.stop();
        super._onClose(closeOptions);
        refreshToolbar();
    }

    #draw() {
        const svg = this.#svg;
        if (!svg) return;
        const { viewBox, html } = this.tab === "plan" ? planSvg(this) : boxSvg(this);
        svg.setAttribute("viewBox", viewBox);
        svg.innerHTML = html;
        this.drawLasers();
    }

    drawLasers() {
        const svg = this.#svg;
        if (!svg) return;
        const own = this.#laser.pointer;
        const others = pointersOn(this.entryId).filter(pointer => mayShow(this.layout, pointer));
        svg.querySelector("[data-azal-lasers]").innerHTML = laserSvg([...others, ...(own ? [{ ...own, userId: game.user.id }] : [])], this);
        const elsewhere = this.element.querySelector("[data-azal-elsewhere]");
        const html = elsewhereHtml(others, this);
        if (elsewhere.dataset.html === html) return;
        elsewhere.dataset.html = html;
        elsewhere.innerHTML = html;
    }

    #zoom(factor, at) {
        if (this.tab === "plan") this.planView = zoomPlan(this.planView, factor, at);
        else this.boxView.zoom = clamp(this.boxView.zoom * factor, BOX_ZOOM.min, BOX_ZOOM.max);
        this.#draw();
    }

    #change(layout, { from = this.layout } = {}) {
        if (JSON.stringify(layout) !== JSON.stringify(from)) {
            this.#undo.push(from);
            if (this.#undo.length > UNDO_MAX) this.#undo.shift();
            this.#save(layout);
        }
        return this.render();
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
            this.#draw();
        }, completed => {
            if (completed && !moved && roomId !== undefined) this.#select(roomId);
        });
    }

    #panPlan(event, svg) {
        const start = this.planView;
        const scale = svg.getScreenCTM().a;
        this.#drag(svg, event, (dx, dy) => { this.planView = movePlan(start, -dx / scale, -dy / scale); });
    }

    #moveBox(event, svg) {
        const [x, y] = this.boxView.offset;
        const scale = svg.getScreenCTM().a;
        this.#drag(svg, event, (dx, dy) => { this.boxView.offset = [x - dx / scale, y - dy / scale]; });
    }

    #turnBox(event, svg) {
        const { yaw, pitch } = this.boxView;
        this.#drag(svg, event, (dx, dy) => {
            this.boxView.yaw = yaw - dx * 0.008;
            this.boxView.pitch = clamp(pitch + dy * 0.008, TILT.min, TILT.max);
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
            else if (resizing) this.layout = changeRoom(before, roomId, { w: Math.max(1, now.x - room.x + 1), h: Math.max(1, now.y - room.y + 1) });
            else this.layout = changeRoom(before, roomId, { x: room.x + now.x - start.x, y: room.y + now.y - start.y });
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
        target.setPointerCapture(pointerId);
        target.addEventListener("pointermove", onMove, { signal });
        for (const type of ["pointerup", "pointercancel"]) {
            target.addEventListener(type, () => {
                listening.abort();
                onEnd(type === "pointerup");
            }, { signal });
        }
    }

    #onPoint(event, svg) {
        if (this.activeTool !== "laser") return;
        const point = svgPoint(svg, event);
        const { layout, deck } = this;
        this.#laser.point(this.entryId, this.tab === "plan"
            ? pointerOnPlan(layout, deck, point, roomAt(layout, deck, point))
            : pointerInBox(layout, this.boxView, {
                point: [point.x, point.y],
                roomId: event.target.closest("[data-room]")?.dataset.room,
                side: event.target.dataset.side,
                deck
            }));
        this.drawLasers();
    }

    #addRoom(rect) {
        if (this.layout.rooms.length >= MAX_ROOMS) return ui.notifications.warn(`A layout holds at most ${MAX_ROOMS} rooms.`);
        const id = newId();
        const room = { id, name: `Room ${this.layout.rooms.length + 1}`, type: this.types[0]?.id, deck: this.deck, ...rect };
        const layout = normalizeLayout({ ...this.layout, rooms: [...this.layout.rooms, room] });
        this.#change(layout);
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
        this.#change(step ? changeRoom(this.layout, room.id, { x: room.x + step[0], y: room.y + step[1] }) : removeRoom(this.layout, room.id))
            .then(() => this.#svg?.focus({ preventScroll: true }));
    }

    #onInput({ target }) {
        if (target.name !== "spread") return;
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
        if (name === "layoutName") return this.#change(normalizeLayout({ ...this.layout, name: value }));
        if (name === "deckDrawn") {
            const index = Number(target.dataset.deck);
            if (target.checked) this.boxView.hidden.delete(index);
            else this.boxView.hidden.add(index);
            return this.#draw();
        }
        if (name === "deckName") {
            return this.#change(normalizeLayout({ ...this.layout, decks: this.layout.decks.map((deck, i) => (i === Number(target.dataset.deck) ? { name: value } : deck)) }));
        }
        if (target.dataset.type) {
            const { type, field } = target.dataset;
            return changeTypes(types => types.map(t => (t.id === type ? { ...t, [field]: value } : t)));
        }
        if (target.dataset.link) {
            return this.#change(normalizeLayout({ ...this.layout, links: this.layout.links.map(link => (link.id === target.dataset.link ? { ...link, kind: value } : link)) }));
        }
        if (target.dataset.room !== undefined) {
            if (name === "deck") this.deck = Number(value);
            return this.#change(changeRoom(this.layout, this.selected, { [name]: value }));
        }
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
            content: '<p>Choose a layout file (.json) saved with Export. Its rooms start hidden from players.</p><input type="file" name="file" accept=".json,application/json">',
            ok: { label: "Import", icon: "fa-solid fa-file-import", callback: (event, button) => button.form.elements.file.files[0]?.text() },
            rejectClose: false
        });
        if (!text) return;
        try {
            const raw = JSON.parse(text);
            if (!Array.isArray(raw?.rooms)) throw new Error("no rooms in the file");
            await addMissingTypes(raw.types);
            this.open(await createLayout(showRooms(normalizeLayout(raw), false)));
            this.render();
        } catch (error) {
            ui.notifications.error(`That is not a layout file: ${error.message}`);
        }
    }

    static #onExport() {
        const data = { ...this.layout, types: typesIn(this.types, this.layout) };
        foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", `${this.layout.name.slugify()}.json`);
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

    static #onRemoveDeck() {
        this.boxView.hidden = new Set();
        this.#change(removeDeck(this.layout, this.deck));
    }

    static #onToggleShown() {
        this.#change(changeRoom(this.layout, this.selected, { shown: !this.#room.shown }));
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

    static #onUnlink(event, target) {
        this.#change(normalizeLayout({ ...this.layout, links: this.layout.links.filter(link => link.id !== target.dataset.id) }));
    }

    static #onRemoveRoom() {
        this.#change(removeRoom(this.layout, this.selected));
    }

    static async #onPlaceRoom() {
        if (!canvas.scene) return ui.notifications.warn("Open a scene to place the room in.");
        const room = this.#room;
        await this.minimize();
        ui.notifications.info(`Click where "${room.name}" goes. It snaps to the doors of linked rooms; hold Shift to stop that. Right-click or Esc cancels.`);
        try {
            await pickPlace(this.layout, this.entryId, room.id, typeOf(this.types, room.type).color);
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

    static #onAddType() {
        return changeTypes(types => [...types, { id: newId(), label: "New type", color: "#72d4ff" }]);
    }

    static async #onRemoveType(event, target) {
        const { id } = target.dataset;
        const used = layouts().reduce((sum, entry) => sum + readLayout(entry).rooms.filter(room => room.type === id).length, 0);
        const label = foundry.utils.escapeHTML(typeOf(this.types, id).label);
        if (used && !await confirm("Delete room type", `${used} rooms use <strong>${label}</strong>. They will have no type and turn grey. Delete it?`)) return;
        return changeTypes(types => types.filter(type => type.id !== id));
    }
}

export function initAreaLayout() {
    Hooks.once("setup", () => foundry.applications.handlebars.loadTemplates([TEMPLATE]));
    const app = () => foundry.applications.instances.get(AreaLayoutApp.DEFAULT_OPTIONS.id);
    registerRoomTypes(() => app()?.render());
    initPlacing();
    initLaser(() => app()?.drawLasers());
    Hooks.on("createJournalEntry", entry => { if (isLayout(entry)) app()?.render(); });
    Hooks.on("updateJournalEntry", entry => { if (isLayout(entry)) app()?.refresh(entry); });
    Hooks.on("deleteJournalEntry", entry => { if (isLayout(entry)) app()?.render(); });
    Hooks.on("canvasReady", () => app()?.render());
}
