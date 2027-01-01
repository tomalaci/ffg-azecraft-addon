import { SceneSpaceApp } from "../ui/scene-space.js";
import { LINK_KINDS, MAX_ROOMS, PLAN, ROOM_TYPES, addDeck, changeRoom, draggedRect, linksOf, normalizeLayout, removeDeck, removeRoom, squaresOf, toggleLink } from "./layout-core.js";
import { boxSvg, planSvg } from "./layout-svg.js";
import { createLayout, isLayout, layouts, readLayout, saveLayout } from "./layout-store.js";
import { initPlacing, pickPlace, placedRooms, removePlacedRoom } from "./place-room.js";

const MODULE_ID = "ffg-azecraft-addon";
const TEMPLATE = `modules/${MODULE_ID}/templates/area-layout/area-layout.hbs`;
const UNDO_MAX = 50;
const STARTING_VIEW = { yaw: 0.6, pitch: 0.65, spread: 1.6, zoom: 1 };
const TILT = { min: 0.15, max: Math.PI / 2 };
const ZOOM = { min: 0.6, max: 5 };

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const options = (entries, chosen) => entries.map(([value, label]) => ({ value, label, selected: value === chosen }));
const labelled = table => Object.entries(table).map(([key, { label }]) => [key, label]);
const newId = () => foundry.utils.randomID();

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
            resetView: AreaLayoutApp.#onResetView,
            showDeck: AreaLayoutApp.#onShowDeck,
            addDeck: AreaLayoutApp.#onAddDeck,
            removeDeck: AreaLayoutApp.#onRemoveDeck,
            toggleLinking: AreaLayoutApp.#onToggleLinking,
            selectRoom: AreaLayoutApp.#onSelectRoom,
            unlink: AreaLayoutApp.#onUnlink,
            removeRoom: AreaLayoutApp.#onRemoveRoom,
            placeRoom: AreaLayoutApp.#onPlaceRoom,
            unplaceRoom: AreaLayoutApp.#onUnplaceRoom
        }
    };

    static PARTS = { body: { template: TEMPLATE, scrollable: [".azal-side"] } };

    entryId = null;
    layout = null;
    deck = 0;
    selected = null;
    linking = false;
    view = { ...STARTING_VIEW, hidden: new Set() };
    #undo = [];
    #draft = null;
    #saving = Promise.resolve();
    #unsaved = 0;

    get entry() {
        return game.journal.get(this.entryId) ?? null;
    }

    open(entry) {
        this.entryId = entry?.id ?? null;
        this.layout = entry ? readLayout(entry) : null;
        this.#undo = [];
        this.deck = 0;
        this.selected = null;
        this.linking = false;
        this.view.hidden = new Set();
    }

    async _prepareContext() {
        const all = layouts();
        if (!all.some(entry => entry.id === this.entryId)) this.open(all[0]);
        const { layout } = this;
        const room = layout?.rooms.find(r => r.id === this.selected);
        const placed = layout ? placedRooms(this.entryId) : new Set();
        return {
            layouts: options(all.map(entry => [entry.id, entry.name]), this.entryId),
            layout,
            plan: PLAN,
            canUndo: this.#undo.length > 0,
            spread: this.view.spread,
            decks: layout?.decks.map((deck, index) => ({ ...deck, index, active: index === this.deck, shown: !this.view.hidden.has(index) })).reverse(),
            manyDecks: layout?.decks.length > 1,
            linking: this.linking,
            room: room && {
                ...room,
                maxSpan: layout.decks.length - room.deck,
                squares: squaresOf(room),
                types: options(labelled(ROOM_TYPES), room.type),
                decks: options(layout.decks.map((deck, index) => [index, deck.name]), room.deck),
                links: linksOf(layout, room.id).map(link => ({ id: link.id, otherId: link.other.id, name: link.other.name, kinds: options(labelled(LINK_KINDS), link.kind) })),
                placed: placed.has(room.id)
            }
        };
    }

    async _onFirstRender(context, renderOptions) {
        await super._onFirstRender(context, renderOptions);
        this.element.addEventListener("change", event => this.#onChange(event));
        this.element.addEventListener("input", event => this.#onInput(event));
    }

    async _onRender(context, renderOptions) {
        await super._onRender(context, renderOptions);
        const plan = this.element.querySelector("[data-azal-plan]");
        const box = this.element.querySelector("[data-azal-box]");
        if (!plan) return;
        plan.addEventListener("pointerdown", event => this.#onPlanPointer(event, plan));
        plan.addEventListener("keydown", event => this.#onPlanKey(event));
        box.addEventListener("pointerdown", event => this.#onBoxPointer(event, box));
        box.addEventListener("wheel", event => {
            event.preventDefault();
            this.view.zoom = clamp(this.view.zoom * (event.deltaY < 0 ? 1.12 : 1 / 1.12), ZOOM.min, ZOOM.max);
            this.#drawBox();
        }, { passive: false });
        this.#draw();
    }

    #draw() {
        const plan = this.element?.querySelector("[data-azal-plan]");
        if (!plan) return;
        plan.innerHTML = planSvg(this.layout, { deck: this.deck, selected: this.selected, linking: this.linking, draft: this.#draft });
        this.#drawBox();
    }

    #drawBox() {
        const { viewBox, html } = boxSvg(this.layout, this.view, this);
        const box = this.element.querySelector("[data-azal-box]");
        box.setAttribute("viewBox", viewBox);
        box.innerHTML = html;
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
        this.layout = layout;
        this.deck = Math.min(this.deck, layout.decks.length - 1);
        if (!layout.rooms.some(room => room.id === this.selected)) this.selected = null;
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
            this.layout = stored;
            this.#undo = [];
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
        return this.render();
    }

    #onPlanPointer(event, plan) {
        if (event.button !== 0) return;
        event.preventDefault();
        plan.focus({ preventScroll: true });
        const roomId = event.target.closest("[data-room]")?.dataset.room ?? null;
        if (this.linking) return this.#select(roomId);

        const toPlan = plan.getScreenCTM().inverse();
        const at = ({ clientX, clientY }) => {
            const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(toPlan);
            return { x: Math.floor(x), y: Math.floor(y) };
        };
        const resizing = Boolean(event.target.closest("[data-handle]"));
        const before = this.layout;
        const room = before.rooms.find(r => r.id === roomId);
        const start = at(event);
        if (room) this.selected = roomId;
        let moved = false;

        const drag = move => {
            const now = at(move);
            if (now.x === start.x && now.y === start.y && !moved) return;
            moved = true;
            if (!room) this.#draft = draggedRect(start, now);
            else if (resizing) this.layout = changeRoom(before, roomId, { w: Math.max(1, now.x - room.x + 1), h: Math.max(1, now.y - room.y + 1) });
            else this.layout = changeRoom(before, roomId, { x: room.x + now.x - start.x, y: room.y + now.y - start.y });
            this.#draw();
        };
        this.#followPointer(plan, event, drag, completed => {
            const draft = this.#draft;
            this.#draft = null;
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

    #addRoom(rect) {
        if (this.layout.rooms.length >= MAX_ROOMS) return ui.notifications.warn(`A layout holds at most ${MAX_ROOMS} rooms.`);
        const id = newId();
        const layout = normalizeLayout({ ...this.layout, rooms: [...this.layout.rooms, { id, name: `Room ${this.layout.rooms.length + 1}`, deck: this.deck, ...rect }] });
        this.selected = id;
        return this.#change(layout);
    }

    #onPlanKey(event) {
        const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const room = this.layout.rooms.find(r => r.id === this.selected);
        const step = steps[event.key];
        if (!room || (!step && !["Delete", "Backspace", "Escape"].includes(event.key))) return;
        // Foundry's own keys would delete or move the tokens selected on the canvas.
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") return this.#select(null);
        this.#change(step ? changeRoom(this.layout, room.id, { x: room.x + step[0], y: room.y + step[1] }) : removeRoom(this.layout, room.id))
            .then(() => this.element?.querySelector("[data-azal-plan]")?.focus({ preventScroll: true }));
    }

    #onBoxPointer(event, box) {
        if (event.button !== 0) return;
        event.preventDefault();
        const roomId = event.target.closest("[data-room]")?.dataset.room ?? null;
        const start = { x: event.clientX, y: event.clientY, yaw: this.view.yaw, pitch: this.view.pitch };
        let turned = false;
        this.#followPointer(box, event, move => {
            const [dx, dy] = [move.clientX - start.x, move.clientY - start.y];
            if (!turned && Math.hypot(dx, dy) < 4) return;
            turned = true;
            this.view.yaw = start.yaw - dx * 0.008;
            this.view.pitch = clamp(start.pitch + dy * 0.008, TILT.min, TILT.max);
            this.#drawBox();
        }, completed => {
            if (turned || !completed) return;
            const room = this.layout.rooms.find(r => r.id === roomId);
            if (room && !this.linking) this.deck = room.deck;
            this.#select(roomId);
        });
    }

    #onInput(event) {
        if (event.target.name !== "spread") return;
        this.view.spread = Number(event.target.value);
        this.#drawBox();
    }

    async #onChange({ target }) {
        const { name, value } = target;
        if (name === "layoutId") {
            await this.#saving;
            this.open(game.journal.get(value));
            return this.render();
        }
        if (name === "layoutName") return this.#change(normalizeLayout({ ...this.layout, name: value }));
        if (name === "deckShown") {
            const index = Number(target.dataset.deck);
            if (target.checked) this.view.hidden.delete(index);
            else this.view.hidden.add(index);
            return this.#drawBox();
        }
        if (name === "deckName") {
            return this.#change(normalizeLayout({ ...this.layout, decks: this.layout.decks.map((deck, i) => (i === Number(target.dataset.deck) ? { name: value } : deck)) }));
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
        this.render();
    }

    static async #onDeleteLayout() {
        const { entry } = this;
        const sure = await foundry.applications.api.DialogV2.confirm({
            window: { title: "Delete layout", icon: "fa-solid fa-trash" },
            content: `<p>Delete <strong>${foundry.utils.escapeHTML(entry.name)}</strong>? This cannot be undone. Rooms already placed in scenes stay there.</p>`,
            rejectClose: false
        });
        if (!sure) return;
        await this.#saving;
        await entry.delete();
    }

    static async #onImport() {
        const text = await foundry.applications.api.DialogV2.prompt({
            window: { title: "Import layout", icon: "fa-solid fa-file-import" },
            content: '<p>Choose a layout file (.json) saved with Export.</p><input type="file" name="file" accept=".json,application/json">',
            ok: { label: "Import", icon: "fa-solid fa-file-import", callback: (event, button) => button.form.elements.file.files[0]?.text() },
            rejectClose: false
        });
        if (!text) return;
        try {
            const raw = JSON.parse(text);
            if (!Array.isArray(raw?.rooms)) throw new Error("no rooms in the file");
            this.open(await createLayout(raw));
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

    static #onResetView() {
        Object.assign(this.view, STARTING_VIEW, { hidden: new Set() });
        this.render();
    }

    static #onShowDeck(event, target) {
        this.deck = Number(target.dataset.deck);
        this.#select(null);
    }

    static #onAddDeck() {
        const layout = addDeck(this.layout);
        this.deck = layout.decks.length - 1;
        this.#change(layout);
    }

    static #onRemoveDeck() {
        this.view.hidden = new Set();
        this.#change(removeDeck(this.layout, this.deck));
    }

    static #onToggleLinking() {
        this.linking = !this.linking;
        this.render();
    }

    static #onSelectRoom(event, target) {
        const room = this.layout.rooms.find(r => r.id === target.dataset.id);
        this.deck = room.deck;
        this.#select(room.id);
    }

    static #onUnlink(event, target) {
        this.#change(normalizeLayout({ ...this.layout, links: this.layout.links.filter(link => link.id !== target.dataset.id) }));
    }

    static #onRemoveRoom() {
        this.#change(removeRoom(this.layout, this.selected));
    }

    static async #onPlaceRoom() {
        if (!canvas.scene) return ui.notifications.warn("Open a scene to place the room in.");
        const room = this.layout.rooms.find(r => r.id === this.selected);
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
}

export function initAreaLayout() {
    Hooks.once("setup", () => foundry.applications.handlebars.loadTemplates([TEMPLATE]));
    initPlacing();
    const app = () => foundry.applications.instances.get(AreaLayoutApp.DEFAULT_OPTIONS.id);
    Hooks.on("updateJournalEntry", entry => { if (isLayout(entry)) app()?.refresh(entry); });
    Hooks.on("deleteJournalEntry", entry => { if (isLayout(entry)) app()?.render(); });
    Hooks.on("canvasReady", () => app()?.render());
}
