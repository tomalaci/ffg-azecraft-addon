import { roomTypeOf } from "./layout-types.js";
import { MODULE_ID, PLACED_FLAG, doorSegment, placementData, roomPlan, snapToDoors } from "./room-plan.js";

const placedFlag = doc => doc.getFlag(MODULE_ID, PLACED_FLAG);

function placedDocuments(scene, layoutId, roomId = null) {
    const ours = doc => {
        const flag = placedFlag(doc);
        return flag?.layout === layoutId && (!roomId || flag.rooms.includes(roomId));
    };
    return { drawings: scene.drawings.filter(ours), walls: scene.walls.filter(ours) };
}

export function placedRooms(layoutId) {
    if (!canvas.scene) return new Set();
    return new Set(placedDocuments(canvas.scene, layoutId).drawings.flatMap(drawing => placedFlag(drawing).rooms));
}

function placedDoors(scene, layoutId) {
    return placedDocuments(scene, layoutId).walls.filter(wall => placedFlag(wall).link).map(wall => ({ wall, c: wall.c, ...placedFlag(wall) }));
}

export async function removePlacedRoom(layoutId, roomId, scene = canvas.scene) {
    const { drawings, walls } = placedDocuments(scene, layoutId, roomId);
    const shared = walls.filter(wall => placedFlag(wall).rooms.length > 1);
    const own = walls.filter(wall => !shared.includes(wall));
    if (shared.length) {
        await scene.updateEmbeddedDocuments("Wall", shared.map(wall => ({
            _id: wall.id,
            flags: { [MODULE_ID]: { [PLACED_FLAG]: { rooms: placedFlag(wall).rooms.filter(id => id !== roomId) } } }
        })));
    }
    if (own.length) await scene.deleteEmbeddedDocuments("Wall", own.map(wall => wall.id));
    if (drawings.length) await scene.deleteEmbeddedDocuments("Drawing", drawings.map(drawing => drawing.id));
}

async function placeRoom(scene, layoutId, plan, { x, y, size }, color) {
    await removePlacedRoom(layoutId, plan.room.id, scene);
    const doors = placedDoors(scene, layoutId);
    const { drawing, walls, shared } = placementData(plan, { x, y, size, layoutId, color }, doors);
    await scene.createEmbeddedDocuments("Drawing", [drawing]);
    await scene.createEmbeddedDocuments("Wall", walls);
    const joined = doors.filter(door => shared.includes(door.link));
    if (joined.length) {
        await scene.updateEmbeddedDocuments("Wall", joined.map(({ wall, rooms }) => ({
            _id: wall.id,
            flags: { [MODULE_ID]: { [PLACED_FLAG]: { rooms: [...rooms, plan.room.id] } } }
        })));
    }
}

function drawPreview(graphics, plan, { x, y, size }) {
    graphics.clear()
        .lineStyle(Math.max(3, size / 20), 0x72d4ff, 1).beginFill(0x72d4ff, 0.18).drawRect(x, y, plan.cols * size, plan.rows * size).endFill();
    graphics.lineStyle(Math.max(6, size / 8), 0xff9d42, 1);
    for (const door of plan.doors) {
        const [x1, y1, x2, y2] = doorSegment(plan, door, { x, y, size });
        graphics.moveTo(x1, y1).lineTo(x2, y2);
    }
}

let cancelPlacing = null;

export function pickPlace(layout, layoutId, roomId) {
    cancelPlacing?.();
    const scene = canvas.scene;
    const plan = roomPlan(layout, roomId);
    const { size } = canvas.grid;
    const doors = placedDoors(scene, layoutId).filter(door => !door.rooms.includes(roomId));
    const graphics = canvas.interface.addChild(new PIXI.Graphics());
    const board = canvas.app.view;

    const originAt = event => {
        const point = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
        const corner = canvas.grid.getTopLeftPoint({ x: point.x - ((plan.cols - 1) * size) / 2, y: point.y - ((plan.rows - 1) * size) / 2 });
        const origin = { x: Math.round(corner.x), y: Math.round(corner.y) };
        return { ...(event.shiftKey ? origin : snapToDoors(plan, origin, size, doors)), size };
    };

    return new Promise(resolve => {
        const listening = new AbortController();
        const finish = placing => {
            listening.abort();
            cancelPlacing = null;
            graphics.destroy();
            resolve(placing);
        };
        cancelPlacing = () => finish();
        const on = (target, type, listener) => target.addEventListener(type, listener, { capture: true, signal: listening.signal });
        const swallow = event => {
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        on(window, "pointermove", event => drawPreview(graphics, plan, originAt(event)));
        on(board, "pointerdown", event => {
            if (event.button === 1) return;
            swallow(event);
            if (event.button === 2) return finish();
            const origin = originAt(event);
            finish(placeRoom(scene, layoutId, plan, origin, roomTypeOf(layout, plan.room).color));
        });
        on(window, "keydown", event => {
            if (event.key !== "Escape") return;
            swallow(event);
            finish();
        });
    });
}

export function initPlacing() {
    Hooks.on("canvasTearDown", () => cancelPlacing?.());
}
