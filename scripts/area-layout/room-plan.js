import { ROOM_TYPES, linksOf, squaresOf } from "./layout-core.js";

export const MODULE_ID = "ffg-azecraft-addon";
export const PLACED_FLAG = "areaLayout";
const FLOOR = `modules/${MODULE_ID}/assets/area-layout/floor.svg`;
const DOOR = "canvas/doors/small/Door_Metal_Gray_E1_1x1.webp";
const OPPOSITE = { north: "south", south: "north", west: "east", east: "west" };
const SNAP_SQUARES = 6;
const FLOOR_TINT = 0.45;

function paler(color) {
    const channels = color.match(/[\da-f]{2}/g).map(hex => Math.round(255 - (255 - parseInt(hex, 16)) * FLOOR_TINT));
    return `#${channels.map(value => value.toString(16).padStart(2, "0")).join("")}`;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function along(room, other, start, size) {
    const from = Math.max(room[start], other[start]);
    const to = Math.min(room[start] + room[size], other[start] + other[size]);
    return { overlap: to - from, at: clamp(((from + to) / 2 - room[start]) / room[size], 0, 1) };
}

function sideTowards(room, other) {
    const across = along(room, other, "x", "w");
    const down = along(room, other, "y", "h");
    if (across.overlap > 0 && down.overlap > 0) return { side: "north", at: across.at };
    if (down.overlap > across.overlap) return { side: other.x > room.x ? "east" : "west", at: down.at };
    return { side: other.y > room.y ? "south" : "north", at: across.at };
}

function nearestFree(wanted, count, taken) {
    return Array.from({ length: count }, (_, cell) => cell)
        .filter(cell => !taken.has(cell))
        .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0];
}

export function roomPlan(layout, roomId) {
    const room = layout.rooms.find(r => r.id === roomId);
    const { cols, rows } = squaresOf(room);
    const taken = { north: new Set(), south: new Set(), west: new Set(), east: new Set() };
    const doors = linksOf(layout, roomId).flatMap(link => {
        const { side, at } = sideTowards(room, link.other);
        const count = side === "north" || side === "south" ? cols : rows;
        const cell = nearestFree(Math.min(count - 1, Math.floor(at * count)), count, taken[side]);
        if (cell === undefined) return [];
        taken[side].add(cell);
        return [{ link: link.id, kind: link.kind, side, cell }];
    });
    return { room, cols, rows, doors };
}

function segment({ cols, rows }, side, from, to, { x, y, size }) {
    const ends = { north: [from, 0, to, 0], south: [from, rows, to, rows], west: [0, from, 0, to], east: [cols, from, cols, to] }[side];
    return ends.map((value, i) => value * size + (i % 2 ? y : x));
}

export const doorSegment = (plan, door, at) => segment(plan, door.side, door.cell, door.cell + 1, at);

function solidWalls(plan, at) {
    return Object.keys(OPPOSITE).flatMap(side => {
        const length = side === "north" || side === "south" ? plan.cols : plan.rows;
        const cells = plan.doors.filter(door => door.side === side).map(door => door.cell).sort((a, b) => a - b);
        const starts = [0, ...cells.map(cell => cell + 1)];
        return starts.map((start, i) => [start, cells[i] ?? length]).filter(([start, end]) => end > start).map(([start, end]) => segment(plan, side, start, end, at));
    });
}

export function snapToDoors(plan, origin, size, placedDoors) {
    const offsets = plan.doors.flatMap(door => placedDoors
        .filter(placed => placed.link === door.link && placed.side === OPPOSITE[door.side])
        .map(placed => {
            const own = doorSegment(plan, door, { ...origin, size });
            return { x: placed.c[0] - own[0], y: placed.c[1] - own[1] };
        }));
    const nearest = offsets.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
    if (!nearest || Math.hypot(nearest.x, nearest.y) > SNAP_SQUARES * size) return origin;
    return { x: origin.x + nearest.x, y: origin.y + nearest.y };
}

export function placementData(plan, { x, y, size, layoutId }, placedDoors = []) {
    const at = { x, y, size };
    const flags = (more = {}) => ({ [MODULE_ID]: { [PLACED_FLAG]: { layout: layoutId, rooms: [plan.room.id], ...more } } });
    const isShared = door => placedDoors.some(placed => placed.link === door.link && placed.c.join() === doorSegment(plan, door, at).join());
    const border = Math.max(4, Math.round(size / 12));
    const color = ROOM_TYPES[plan.room.type].color;
    return {
        drawing: {
            x, y,
            shape: { type: "r", width: plan.cols * size, height: plan.rows * size },
            fillType: 2, fillColor: paler(color), fillAlpha: 1, texture: FLOOR,
            strokeWidth: border, strokeColor: color, strokeAlpha: 1,
            sort: -100, locked: true, flags: flags()
        },
        walls: [
            ...solidWalls(plan, at).map(c => ({ c, flags: flags() })),
            ...plan.doors.filter(door => door.kind !== "open" && !isShared(door)).map(door => ({
                c: doorSegment(plan, door, at),
                door: 1,
                ds: door.kind === "blocked" ? 2 : 0,
                animation: { type: "slide", texture: DOOR },
                flags: flags({ link: door.link, side: door.side })
            }))
        ],
        shared: plan.doors.filter(isShared).map(door => door.link)
    };
}
