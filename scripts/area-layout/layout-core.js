export const PLAN = Object.freeze({ width: 48, height: 30 });
export const MAX_DECKS = 12;
export const MAX_ROOMS = 200;
export const NAME_MAX = 60;
const NOTES_MAX = 2000;
const SQUARES_MAX = 60;
const SQUARES_PER_CELL = 2;

export const LINK_KINDS = Object.freeze({
    door: { label: "Door" },
    open: { label: "Open passage" },
    climb: { label: "Climbable passage" },
    mechanical: { label: "Mechanical passage" },
    blocked: { label: "Blocked or locked" }
});

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function int(value, min, max, fallback = min) {
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? clamp(number, min, max) : fallback;
}

export const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
export const cleanId = value => (typeof value === "string" && /^[\w-]{1,32}$/.test(value) ? value : null);
export const list = value => (Array.isArray(value) ? value : []);

export function uniqueById(entries) {
    const seen = new Set();
    return entries.filter(entry => entry && !seen.has(entry.id) && seen.add(entry.id));
}

function normalizeRoom(raw, deckCount) {
    const id = cleanId(raw?.id);
    if (!id) return null;
    const deck = int(raw.deck, 0, deckCount - 1);
    const w = int(raw.w, 1, PLAN.width);
    const h = int(raw.h, 1, PLAN.height);
    return {
        id,
        name: text(raw.name, NAME_MAX) || "Room",
        type: cleanId(raw.type) ?? "",
        shown: raw.shown === true,
        deck,
        span: int(raw.span, 1, deckCount - deck),
        x: int(raw.x, 0, PLAN.width - w),
        y: int(raw.y, 0, PLAN.height - h),
        w,
        h,
        cols: int(raw.cols, 0, SQUARES_MAX),
        rows: int(raw.rows, 0, SQUARES_MAX),
        notes: text(raw.notes, NOTES_MAX)
    };
}

export function normalizeLayout(raw) {
    const decks = list(raw?.decks).slice(0, MAX_DECKS).map((deck, index) => ({ name: text(deck?.name, NAME_MAX) || `Deck ${index + 1}` }));
    if (!decks.length) decks.push({ name: "Main deck" });
    const rooms = uniqueById(list(raw?.rooms).map(room => normalizeRoom(room, decks.length))).slice(0, MAX_ROOMS);
    const roomIds = new Set(rooms.map(room => room.id));
    const pairs = new Set();
    const links = uniqueById(list(raw?.links).map(link => {
        const pair = [link?.a, link?.b].sort().join("|");
        if (!cleanId(link?.id) || link.a === link.b || !roomIds.has(link.a) || !roomIds.has(link.b) || pairs.has(pair)) return null;
        pairs.add(pair);
        return { id: link.id, a: link.a, b: link.b, kind: Object.hasOwn(LINK_KINDS, link.kind) ? link.kind : "door" };
    }));
    return { name: text(raw?.name, NAME_MAX) || "New layout", decks, rooms, links };
}

export function squaresOf(room) {
    return {
        cols: room.cols || Math.min(SQUARES_MAX, room.w * SQUARES_PER_CELL),
        rows: room.rows || Math.min(SQUARES_MAX, room.h * SQUARES_PER_CELL)
    };
}

export function changeRoom(layout, id, changes) {
    return normalizeLayout({ ...layout, rooms: layout.rooms.map(room => (room.id === id ? { ...room, ...changes } : room)) });
}

export function removeRoom(layout, id) {
    return normalizeLayout({ ...layout, rooms: layout.rooms.filter(room => room.id !== id) });
}

export function addDeck(layout) {
    return normalizeLayout({ ...layout, decks: [...layout.decks, { name: `Deck ${layout.decks.length + 1}` }] });
}

export function removeDeck(layout, index) {
    if (layout.decks.length < 2) return layout;
    const rooms = layout.rooms.filter(room => room.deck !== index).map(room => {
        if (room.deck > index) return { ...room, deck: room.deck - 1 };
        return room.deck + room.span > index ? { ...room, span: room.span - 1 } : room;
    });
    return normalizeLayout({ ...layout, decks: layout.decks.filter((_, i) => i !== index), rooms });
}

export function toggleLink(layout, a, b, id) {
    const joins = link => (link.a === a && link.b === b) || (link.a === b && link.b === a);
    if (layout.links.some(joins)) return normalizeLayout({ ...layout, links: layout.links.filter(link => !joins(link)) });
    const deckOf = roomId => layout.rooms.find(room => room.id === roomId)?.deck;
    return normalizeLayout({ ...layout, links: [...layout.links, { id, a, b, kind: deckOf(a) === deckOf(b) ? "door" : "climb" }] });
}

export function showRooms(layout, shown) {
    return { ...layout, rooms: layout.rooms.map(room => ({ ...room, shown })) };
}

/** What players may see: rooms the GM has shown, without notes, and no names of decks that hold none of them. */
export function playerLayout(layout) {
    const rooms = layout.rooms.filter(room => room.shown).map(room => ({ ...room, notes: "" }));
    const ids = new Set(rooms.map(room => room.id));
    return {
        ...layout,
        decks: layout.decks.map((deck, index) => (rooms.some(room => isOnDeck(room, index)) ? deck : { name: "", unseen: true })),
        rooms,
        links: layout.links.filter(link => ids.has(link.a) && ids.has(link.b))
    };
}

export const roomAt = (layout, deck, { x, y }) => layout.rooms.findLast(room => isOnDeck(room, deck) && x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.h);

export function bounds(layout) {
    const { rooms } = layout;
    if (!rooms.length) return { left: 0, top: 0, right: PLAN.width, bottom: PLAN.height };
    return {
        left: Math.min(...rooms.map(room => room.x)),
        top: Math.min(...rooms.map(room => room.y)),
        right: Math.max(...rooms.map(room => room.x + room.w)),
        bottom: Math.max(...rooms.map(room => room.y + room.h))
    };
}

export function linksOf(layout, roomId) {
    return layout.links.filter(link => link.a === roomId || link.b === roomId).map(link => ({
        ...link,
        other: layout.rooms.find(room => room.id === (link.a === roomId ? link.b : link.a))
    }));
}

export const isOnDeck = (room, deck) => room.deck <= deck && deck < room.deck + room.span;

export function overlapping(layout) {
    const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h && a.deck < b.deck + b.span && b.deck < a.deck + a.span;
    return new Set(layout.rooms.filter(room => layout.rooms.some(other => other !== room && meet(room, other))).map(room => room.id));
}

export function draggedRect(from, to) {
    const x = clamp(Math.min(from.x, to.x), 0, PLAN.width - 1);
    const y = clamp(Math.min(from.y, to.y), 0, PLAN.height - 1);
    return {
        x, y,
        w: clamp(Math.max(from.x, to.x), 0, PLAN.width - 1) - x + 1,
        h: clamp(Math.max(from.y, to.y), 0, PLAN.height - 1) - y + 1
    };
}
