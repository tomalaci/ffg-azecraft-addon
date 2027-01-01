import { clamp } from "./clean.js";
import { bounds } from "./layout-core.js";

const ROOM_HEIGHT = 1.6;
const DECK_HEIGHT = 2;

export function makeProjection({ yaw, pitch }) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const [tilt, rise] = [Math.sin(pitch), Math.cos(pitch)];
    return ([x, y, z]) => [x * cos - y * sin, (x * sin + y * cos) * tilt - z * rise];
}

function boxOf(room, spread, center) {
    const level = DECK_HEIGHT * spread;
    const bottom = room.deck * level;
    return {
        room,
        min: [room.x - center[0], room.y - center[1], bottom],
        max: [room.x + room.w - center[0], room.y + room.h - center[1], bottom + (room.span - 1) * level + ROOM_HEIGHT]
    };
}

function whichIsInFront(a, b, towardsViewer) {
    const signs = new Set();
    for (const axis of [0, 1, 2]) {
        if (Math.abs(towardsViewer[axis]) < 1e-9) continue;
        if (a.max[axis] <= b.min[axis]) signs.add(Math.sign(towardsViewer[axis]));
        else if (b.max[axis] <= a.min[axis]) signs.add(-Math.sign(towardsViewer[axis]));
    }
    return signs.size === 1 ? [...signs][0] : 0;
}

export function backToFront(boxes, { yaw, pitch }) {
    const towardsViewer = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
    const nearness = box => [0, 1, 2].reduce((sum, axis) => sum + ((box.min[axis] + box.max[axis]) / 2) * towardsViewer[axis], 0);
    const waiting = [...boxes].sort((a, b) => nearness(a) - nearness(b));
    const sorted = [];
    while (waiting.length) {
        const free = waiting.findIndex(box => waiting.every(other => other === box || whichIsInFront(box, other, towardsViewer) >= 0));
        sorted.push(...waiting.splice(Math.max(0, free), 1));
    }
    return sorted;
}

function facesOf({ min, max }, { yaw }) {
    const [x1, y1, z1] = min;
    const [x2, y2, z2] = max;
    const x = Math.sin(yaw) > 0 ? x2 : x1;
    const y = Math.cos(yaw) > 0 ? y2 : y1;
    return [
        { side: "x", corners: [[x, y1, z1], [x, y2, z1], [x, y2, z2], [x, y1, z2]] },
        { side: "y", corners: [[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2]] },
        { side: "top", corners: [[x1, y1, z2], [x2, y1, z2], [x2, y2, z2], [x1, y2, z2]] }
    ];
}

const middle = ({ min, max }) => min.map((value, axis) => (value + max[axis]) / 2);

function stage(layout, { yaw, pitch, spread = 1 }) {
    const { left, top, right, bottom } = bounds(layout);
    const center = [(left + right) / 2, (top + bottom) / 2];
    const level = DECK_HEIGHT * spread;
    const seen = layout.decks.flatMap((deck, index) => (deck.unseen ? [] : [index]));
    const floor = (seen[0] ?? 0) * level;
    const ceiling = (seen.at(-1) ?? 0) * level + ROOM_HEIGHT;
    const lift = (floor + ceiling) / 2;
    const turn = makeProjection({ yaw, pitch });
    const project = ([x, y, z]) => turn([x, y, z - lift]);
    return {
        center, level, lift, floor, ceiling, project,
        boxOf: room => boxOf(room, spread, center),
        frame: z => [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => project([x - center[0], y - center[1], z]))
    };
}

export function boxScene(layout, view) {
    const { hidden = new Set() } = view;
    const { level, floor, ceiling, project, boxOf: box, frame } = stage(layout, view);
    const rooms = layout.rooms.filter(room => Array.from({ length: room.span }, (_, i) => room.deck + i).some(deck => !hidden.has(deck)));
    const boxes = new Map(rooms.map(room => [room.id, box(room)]));
    const outline = [...frame(floor), ...frame(ceiling)];
    const reach = axis => Math.max(...outline.map(point => Math.abs(point[axis]))) + 1;

    return {
        reach: [reach(0), reach(1)],
        decks: layout.decks.map((deck, index) => ({ ...deck, index, corners: frame(index * level) })).filter(deck => !deck.unseen && !hidden.has(deck.index)),
        boxes: backToFront([...boxes.values()], view).map(({ room, min, max }) => ({
            room,
            faces: facesOf({ min, max }, view).map(face => ({ side: face.side, points: face.corners.map(project) })),
            label: project([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, max[2]])
        })),
        links: layout.links.filter(link => boxes.has(link.a) && boxes.has(link.b))
            .map(link => ({ id: link.id, kind: link.kind, from: project(middle(boxes.get(link.a))), to: project(middle(boxes.get(link.b))) }))
    };
}

function onFace({ min, max }, side, [u, v], { yaw, pitch }, lift) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const [tilt, rise] = [Math.sin(pitch), Math.cos(pitch)];
    const heightAt = (x, y) => ((x * sin + y * cos) * tilt - v) / rise + lift;
    if (side === "x") {
        const x = sin > 0 ? max[0] : min[0];
        const y = (x * cos - u) / sin;
        return [x, y, heightAt(x, y)];
    }
    if (side === "y") {
        const y = cos > 0 ? max[1] : min[1];
        const x = (u + y * sin) / cos;
        return [x, y, heightAt(x, y)];
    }
    const depth = (v + (max[2] - lift) * rise) / tilt;
    return [u * cos + depth * sin, depth * cos - u * sin, max[2]];
}

/**
 * A pointer is a place in the layout, not on the screen, so that it can be drawn in either view from any angle:
 * plan coordinates, a deck, and the room it touches with how far up that room (0 to 1).
 */
export function pointerInBox(layout, view, { point, roomId, side, deck }) {
    const { center, level, lift, boxOf: box } = stage(layout, view);
    const room = layout.rooms.find(r => r.id === roomId);
    if (!room) {
        const floor = { min: [0, 0, 0], max: [0, 0, deck * level] };
        const [x, y] = onFace(floor, "top", point, view, lift);
        return { x: x + center[0], y: y + center[1], deck, room: null, rise: 0 };
    }
    const { min, max } = box(room);
    const [x, y, z] = onFace({ min, max }, side, point, view, lift);
    const rise = clamp((z - min[2]) / (max[2] - min[2]), 0, 1);
    return { x: x + center[0], y: y + center[1], deck: room.deck + Math.min(room.span - 1, Math.floor(rise * room.span)), room: room.id, rise };
}

export function pointerOnPlan(layout, deck, { x, y }, room) {
    return { x, y, deck, room: room?.id ?? null, rise: room ? (deck - room.deck + 1) / room.span : 0 };
}

export function projectPointer(layout, view, { x, y, deck, room: roomId, rise }) {
    const { center, level, project, boxOf: box } = stage(layout, view);
    const room = layout.rooms.find(r => r.id === roomId);
    const { min, max } = room ? box(room) : { min: [0, 0, deck * level], max: [0, 0, deck * level] };
    return project([x - center[0], y - center[1], min[2] + (max[2] - min[2]) * rise]);
}
