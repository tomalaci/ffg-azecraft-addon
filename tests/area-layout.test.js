import { test } from "node:test";
import assert from "node:assert/strict";

import { PLAN, addTo, changeIn, draggedRect, normalizeLayout, overlapping, removeDeck, playerLayout, removeFrom, roomAt, showRooms, squaresOf, toggleLink } from "../scripts/area-layout/layout-core.js";
import { backToFront, boxScene, makeProjection, pointerInBox, pointerOnPlan, projectPointer } from "../scripts/area-layout/box-view.js";
import { CoveredScene } from "../scripts/area-layout/covered-scene.js";
import { LaserSender, initLaser, mayShow, pointersOn } from "../scripts/area-layout/laser.js";
import { fitLabel, fitPlan, movePlan, planViewBox, zoomPlan } from "../scripts/area-layout/plan-view.js";
import { linkTypeOf, roomTypeOf } from "../scripts/area-layout/layout-types.js";
import { layouts } from "../scripts/area-layout/layout-store.js";
import { initShowPlayers, showPlayers } from "../scripts/area-layout/show-players.js";
import { USERS, stubFoundry } from "./foundry-stub.js";
import { placementData, roomPlan, snapToDoors } from "../scripts/area-layout/room-plan.js";

const room = (id, x, y, w, h, more) => ({ id, name: id, x, y, w, h, deck: 0, ...more });
const layoutOf = (rooms, links = [], decks = 1) => normalizeLayout({ name: "Test", decks: Array(decks).fill({}), rooms, links });

test("an imported layout is cleaned: sizes fit the plan, broken and double links go", () => {
    const layout = normalizeLayout({
        rooms: [room("a", 999, -5, 999, 2, { type: "<b>", deck: 9 }), room("a", 0, 0, 1, 1), room("b", 0, 0, 2, 2), room("<b>", 0, 0, 1, 1), null],
        links: [{ id: "1", a: "a", b: "b", kind: "door" }, { id: "2", a: "b", b: "a" }, { id: "3", a: "a", b: "gone" }, { id: "4", a: "a", b: "a" }]
    });
    assert.deepEqual(layout.rooms.map(r => r.id), ["a", "b"]);
    assert.deepEqual([layout.rooms[0].x, layout.rooms[0].y, layout.rooms[0].w], [0, 0, PLAN.width]);
    assert.deepEqual([layout.rooms[0].type, layout.rooms[0].deck], ["", 0]);
    assert.deepEqual(layout.links, [{ id: "1", a: "a", b: "b", kind: "door" }]);
    assert.equal(normalizeLayout(null).decks.length, 1);
    assert.deepEqual(normalizeLayout(layout), layout);
});

test("removing a room removes its links, removing a deck its rooms; higher decks move down and tall rooms shrink", () => {
    const layout = layoutOf([room("a", 0, 0, 2, 2), room("b", 5, 0, 2, 2, { deck: 1 }), room("c", 9, 0, 2, 2, { deck: 2 }), room("tall", 20, 0, 2, 2, { span: 3 })], [{ id: "l", a: "a", b: "c" }], 3);
    assert.equal(removeFrom(layout, "rooms", "a").links.length, 0);
    const fewer = removeDeck(layout, 1);
    assert.deepEqual(fewer.rooms.map(r => [r.id, r.deck, r.span]), [["a", 0, 1], ["c", 1, 1], ["tall", 0, 2]]);
});

test("linking twice removes the link; rooms on different decks get a climbable passage", () => {
    const layout = layoutOf([room("a", 0, 0, 2, 2), room("b", 2, 0, 2, 2), room("up", 0, 0, 2, 2, { deck: 1 })], [], 2);
    const linked = toggleLink(layout, "a", "b", "1");
    assert.equal(linked.links[0].kind, "door");
    assert.equal(toggleLink(linked, "b", "a", "2").links.length, 0);
    assert.equal(toggleLink(layout, "a", "up", "3").links[0].kind, "climb");
});

test("rooms that share space on a deck are reported, neighbours and other decks are not", () => {
    const layout = layoutOf([room("a", 0, 0, 3, 3), room("b", 2, 2, 3, 3), room("next", 5, 2, 2, 2), room("above", 0, 0, 3, 3, { deck: 1 })], [], 2);
    assert.deepEqual([...overlapping(layout)], ["a", "b"]);
});

test("dragging makes the same rectangle in every direction and stays on the plan", () => {
    assert.deepEqual(draggedRect({ x: 5, y: 6 }, { x: 2, y: 3 }), { x: 2, y: 3, w: 4, h: 4 });
    assert.deepEqual(draggedRect({ x: PLAN.width - 2, y: 0 }, { x: 999, y: -9 }), { x: PLAN.width - 2, y: 0, w: 2, h: 1 });
});

test("seen from straight above the 3D view is the plan", () => {
    const project = makeProjection({ yaw: 0, pitch: Math.PI / 2 });
    const [x, y] = project([3, 4, 7]);
    assert.ok(Math.abs(x - 3) < 1e-9 && Math.abs(y - 4) < 1e-9);
});

test("boxes are drawn back to front from every direction", () => {
    const box = (name, min, max) => ({ name, min, max });
    const boxes = [box("near", [0, 5, 0], [9, 6, 1]), box("far", [0, 0, 0], [9, 1, 1]), box("above", [0, 0, 2], [9, 6, 3])];
    const names = yaw => backToFront(boxes, { yaw, pitch: 0.6 }).map(b => b.name);
    assert.deepEqual(names(0), ["far", "near", "above"]);
    assert.deepEqual(names(Math.PI), ["near", "far", "above"]);
});

test("a long box beside small ones keeps its place although its middle is nearer", () => {
    const boxes = [{ name: "long", min: [0, 0, 0], max: [1, 20, 1] }, { name: "small", min: [1, 0, 0], max: [2, 1, 1] }];
    assert.deepEqual(backToFront(boxes, { yaw: 0.4, pitch: 0.5 }).map(b => b.name), ["long", "small"]);
});

test("boxes that cover each other in a ring still all get drawn", () => {
    const ring = [
        { min: [0, 0, 0], max: [10, 1, 1] }, { min: [9, 0, 1], max: [10, 10, 2] }, { min: [9, 9, -5], max: [10, 10, 1] }, { min: [0, 0, 1], max: [1, 1, 9] }
    ];
    for (let yaw = 0; yaw < 6.3; yaw += 0.3) assert.equal(backToFront(ring, { yaw, pitch: 0.5 }).length, 4);
});

test("hiding decks hides their rooms and links, but not a tall room that reaches a shown deck", () => {
    const layout = layoutOf([room("a", 0, 0, 2, 2), room("b", 3, 0, 2, 2, { deck: 1 }), room("tall", 6, 0, 2, 2, { span: 2 })], [{ id: "l", a: "a", b: "b" }], 2);
    const scene = boxScene(layout, { yaw: 0.5, pitch: 0.5, hidden: new Set([0]) });
    assert.deepEqual(scene.boxes.map(b => b.room.id).sort(), ["b", "tall"]);
    assert.equal(scene.links.length, 0);
    assert.equal(boxScene(layoutOf([]), { yaw: 0, pitch: 1 }).boxes.length, 0);
});

test("the view always fits the whole layout", () => {
    const layout = layoutOf([room("a", 0, 0, 4, 2), room("b", 40, 20, 8, 8, { deck: 2 })], [], 3);
    for (let yaw = 0; yaw < 6.3; yaw += 0.5) {
        const { reach, boxes } = boxScene(layout, { yaw, pitch: 0.7, spread: 2 });
        for (const point of boxes.flatMap(b => b.faces.flatMap(f => f.points))) assert.ok(Math.abs(point[0]) <= reach[0] && Math.abs(point[1]) <= reach[1]);
    }
});

test("squares follow the box until they are set", () => {
    const layout = layoutOf([room("a", 0, 0, 3, 4)]);
    assert.deepEqual(squaresOf(layout.rooms[0]), { cols: 6, rows: 8 });
    assert.deepEqual(squaresOf(changeIn(layout, "rooms", "a", { cols: 20 }).rooms[0]), { cols: 20, rows: 8 });
});

const pair = layoutOf([room("a", 0, 0, 3, 3), room("b", 3, 0, 4, 3), room("c", 0, 3, 3, 2)], [{ id: "ab", a: "a", b: "b", kind: "door" }, { id: "ac", a: "a", b: "c", kind: "open" }]);

test("doorways face the linked room", () => {
    assert.deepEqual(roomPlan(pair, "a").doors, [{ link: "ab", passage: "door", side: "east", cell: 3 }, { link: "ac", passage: "open", side: "south", cell: 3 }]);
    assert.equal(roomPlan(pair, "b").doors[0].side, "west");
});

test("several links on one side never share a square, and a full side drops the rest", () => {
    const others = [0, 1, 2].map(i => room(`o${i}`, 5, 0, 2, 2));
    const layout = layoutOf([room("a", 0, 0, 1, 1), ...others], others.map((o, i) => ({ id: `l${i}`, a: "a", b: o.id })));
    assert.deepEqual(roomPlan(layout, "a").doors.map(d => d.cell).sort(), [0, 1]);
});

const wallLength = walls => walls.reduce((sum, { c: [x1, y1, x2, y2] }) => sum + Math.abs(x2 - x1) + Math.abs(y2 - y1), 0);

test("walls and doors together close the room, apart from open passages", () => {
    const { walls, drawing } = placementData(roomPlan(pair, "a"), { x: 100, y: 200, size: 100, layoutId: "L", color: "#ff0000" });
    assert.equal(wallLength(walls), 2400 - 100);
    assert.deepEqual(walls.find(w => w.door).c, [700, 500, 700, 600]);
    assert.deepEqual([drawing.shape.width, drawing.shape.height], [600, 600]);
});

test("a linked room snaps so that the doorways meet, and then shares the door", () => {
    const first = placementData(roomPlan(pair, "a"), { x: 0, y: 0, size: 100, layoutId: "L", color: "#ff0000" });
    const doors = first.walls.filter(w => w.door).map(w => ({ c: w.c, ...w.flags["ffg-azecraft-addon"].areaLayout }));
    const plan = roomPlan(pair, "b");
    const origin = snapToDoors(plan, { x: 700, y: 100 }, 100, doors);
    assert.deepEqual(origin, { x: 600, y: 0 });
    const second = placementData(plan, { ...origin, size: 100, layoutId: "L", color: "#ff0000" }, doors);
    assert.deepEqual(second.shared, ["ab"]);
    assert.equal(second.walls.filter(w => w.door).length, 0);
    assert.deepEqual(snapToDoors(plan, { x: 2000, y: 0 }, 100, doors), { x: 2000, y: 0 });
});

test("a blocked link makes a locked door", () => {
    const layout = layoutOf([room("a", 0, 0, 1, 1), room("b", 1, 0, 1, 1)], [{ id: "x", a: "a", b: "b", kind: "blocked" }]);
    assert.equal(placementData(roomPlan(layout, "a"), { x: 0, y: 0, size: 50, layoutId: "L", color: "#ff0000" }).walls.find(w => w.door).ds, 2);
});

const tower = showRooms(layoutOf([room("a", 2, 3, 4, 4), room("b", 20, 10, 6, 3, { deck: 1, span: 2 }), room("top", 20, 10, 2, 2, { deck: 3 })], [], 4), true);

test("a pointer on any visible wall or roof of a box comes back to the same spot from every angle", () => {
    for (let yaw = 0.2; yaw < 6.2; yaw += 0.7) {
        const view = { yaw, pitch: 0.7, spread: 1.4 };
        for (const box of boxScene(tower, view).boxes) {
            for (const { side, points } of box.faces) {
                const point = [0, 1].map(axis => points[0][axis] * 0.5 + points[1][axis] * 0.2 + points[2][axis] * 0.3);
                const pointer = pointerInBox(tower, view, { point, roomId: box.room.id, side, deck: 0 });
                const back = projectPointer(tower, view, pointer);
                assert.ok(Math.hypot(back[0] - point[0], back[1] - point[1]) < 1e-6, `${side} at ${yaw}`);
                assert.ok(pointer.x >= box.room.x - 1e-6 && pointer.x <= box.room.x + box.room.w + 1e-6 && pointer.y >= box.room.y - 1e-6 && pointer.y <= box.room.y + box.room.h + 1e-6);
            }
        }
    }
});

test("a pointer beside the rooms lies on the chosen deck", () => {
    const view = { yaw: 0.9, pitch: 0.6, spread: 2 };
    const pointer = pointerInBox(tower, view, { point: [3, -1], deck: 2 });
    const back = projectPointer(tower, view, pointer);
    assert.equal(pointer.deck, 2);
    assert.ok(Math.hypot(back[0] - 3, back[1] + 1) < 1e-6);
});

test("a pointer on the plan knows its room and how high that deck is in it", () => {
    const at = { x: 21, y: 11 };
    assert.deepEqual(pointerOnPlan(tower, 2, at, roomAt(tower, 2, at)), { ...at, deck: 2, room: "b", rise: 1 });
    assert.equal(pointerOnPlan(tower, 1, at, roomAt(tower, 1, at)).rise, 0.5);
    assert.equal(pointerOnPlan(tower, 0, at, roomAt(tower, 0, at)).room, null);
});

test("players get only shown rooms, their links and their decks' names, and no notes", () => {
    const layout = layoutOf([room("a", 0, 0, 2, 2, { shown: true, notes: "secret" }), room("b", 2, 0, 2, 2), room("c", 4, 0, 2, 2, { deck: 2, shown: true })], [{ id: "1", a: "a", b: "b" }, { id: "2", a: "a", b: "c" }], 3);
    const seen = playerLayout(layout);
    assert.deepEqual(seen.rooms.map(r => [r.id, r.notes]), [["a", ""], ["c", ""]]);
    assert.deepEqual(seen.links.map(l => l.id), ["2"]);
    assert.deepEqual(seen.decks.map(d => Boolean(d.unseen)), [false, true, false]);
    assert.deepEqual(boxScene(seen, { yaw: 1, pitch: 1 }).decks.map(d => d.index), [0, 2]);
    assert.equal(mayShow(seen, { deck: 0, room: "b" }), false);
    assert.equal(mayShow(seen, { deck: 1, room: null }), false);
    assert.equal(mayShow(seen, { deck: 0, room: null }), true);
});

test("new rooms are hidden from players", () => assert.equal(layoutOf([room("a", 0, 0, 1, 1)]).rooms[0].shown, false));

test("zooming keeps the spot under the mouse in place", () => {
    const view = fitPlan(tower);
    const at = { x: 15, y: 8 };
    const share = v => { const [x, y, w, h] = planViewBox(v).split(" ").map(Number); return [(at.x - x) / w, (at.y - y) / h]; };
    const closer = zoomPlan(view, 1.5, at);
    share(closer).forEach((value, i) => assert.ok(Math.abs(value - share(view)[i]) < 1e-9));
    assert.ok(zoomPlan(view, 1e9).zoom < 100);
    assert.equal(movePlan(view, 1e9, 0).x, PLAN.width);
});

test("a name is written across, else upwards, else diagonally, and always stays inside its room", () => {
    const degrees = (name, w, h) => {
        const { size, angle } = fitLabel({ name, w, h });
        const [length, cos, sin] = [name.length * 0.55 * size, Math.cos(angle), Math.sin(angle)];
        assert.ok(size > 0 && length * cos + size * sin < w && length * sin + size * cos < h, `${name} in ${w} by ${h}`);
        return Math.round(angle * 180 / Math.PI);
    };
    assert.equal(degrees("Canteen", 6, 6), 0);
    assert.equal(degrees("Canteen", 2, 6), 90);
    assert.equal(degrees("Maintenance", 3, 3), 45);
    assert.equal(degrees("A very long name of a room", 8, 1), 0);
    assert.equal(degrees("A very long name of a room", 1, 8), 90);
});

test("the plan opens with every room in view", () => {
    const [x, y, w, h] = planViewBox(fitPlan(tower)).split(" ").map(Number);
    for (const r of tower.rooms) assert.ok(r.x >= x && r.y >= y && r.x + r.w <= x + w && r.y + r.h <= y + h);
});

test("each layout has its own room and connection types; rooms and connections of a deleted type have none", () => {
    const layout = layoutOf([room("a", 0, 0, 1, 1, { type: "lab" }), room("b", 1, 0, 1, 1)], [{ id: "x", a: "a", b: "b", kind: "blocked" }]);
    assert.equal(roomTypeOf(layout, layout.rooms[0]).label, "Lab");
    const own = changeIn(addTo(layout, "linkTypes", { id: "vent", label: "Vent", line: "zigzag", color: "red", passage: "open" }), "links", "x", { kind: "vent" });
    assert.deepEqual([linkTypeOf(own, own.links[0]).line, roomPlan(own, "a").doors[0].passage], ["solid", "open"]);
    assert.match(linkTypeOf(own, own.links[0]).color, /^#/);
    const bare = removeFrom(removeFrom(own, "linkTypes", "vent"), "types", "lab");
    assert.deepEqual([linkTypeOf(bare, bare.links[0]).label, roomTypeOf(bare, bare.rooms[0]).label], ["No type", "No type"]);
    assert.equal(layout.linkTypes.length, 5);
    const none = normalizeLayout({ ...layout, types: [], linkTypes: [], links: [] });
    assert.deepEqual([none.types, none.linkTypes, toggleLink(none, "a", "b", "1").links[0].kind], [[], [], ""]);
});

test("players can pick a layout only when the GM shows it, even if its rooms are shown or none are", () => {
    const entry = (name, shown, rooms) => ({ name, flags: { "ffg-azecraft-addon": { areaLayout: { shown, rooms } } } });
    const journal = [entry("Open", true, []), entry("Secret", false, [room("a", 0, 0, 1, 1, { shown: true })]), { name: "Diary" }];
    stubFoundry({ as: USERS.player, journal });
    assert.deepEqual(layouts().map(e => e.name), ["Open"]);
    stubFoundry({ journal });
    assert.deepEqual(layouts().map(e => e.name), ["Open", "Secret"]);
});

test("showing a layout opens it for players, but not for GMs or when a player asks", async () => {
    const opened = [];
    const world = stubFoundry({ as: USERS.player });
    initShowPlayers(view => opened.push([view.layout, view.tab, view.deck]));
    await world.fire("ready");
    showPlayers({ layout: "L", tab: "box", deck: 1 });
    world.receive(world.sent[0], USERS.other);
    assert.deepEqual(opened, []);
    world.receive(world.sent[0], USERS.gm);
    assert.deepEqual(opened, [["L", "box", 1]]);
    stubFoundry({ as: USERS.gm }).receive(world.sent[0], USERS.gm);
    assert.equal(opened.length, 1);
});

test("a laser pointer reaches the others, follows its layout and goes out when it stops", async () => {
    const world = stubFoundry({ as: USERS.player });
    let drawn = 0;
    initLaser(() => drawn++);
    await world.fire("ready");
    const sender = new LaserSender();
    sender.point("L", () => ({ x: 1, y: 2, deck: 0, room: null, rise: 0 }));
    sender.point("L", () => assert.fail("a move between two messages is not worked out"));
    sender.point("L", () => ({ x: 3, y: 4, deck: 0, room: null, rise: 0 }));
    await world.settled();
    assert.deepEqual(world.sent.map(m => m.x), [1, 3]);
    world.receive(world.sent[1], USERS.gm);
    assert.deepEqual(pointersOn("L").map(p => [p.userId, p.x]), [["gm", 3]]);
    assert.equal(pointersOn("other").length, 0);
    sender.stop();
    world.receive(world.sent.at(-1), USERS.gm);
    assert.equal(pointersOn("L").length, 0);
    assert.equal(drawn, 2);
});

test("a covered scene is drawn a few times a second, rarely while the layout is in use, and normally afterwards", t => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    let now = 10000;
    t.mock.method(performance, "now", () => now);
    const ticker = { started: true, autoStart: true, minFPS: 10, drawn: 0, start() { this.started = true; }, stop() { this.started = false; }, update() { this.drawn++; } };
    globalThis.canvas = { app: { ticker } };
    const classes = new Set();
    globalThis.document = { hidden: false, body: { classList: { add: name => classes.add(name), remove: name => classes.delete(name) } } };
    t.after(() => { delete globalThis.canvas; delete globalThis.document; });
    const state = { covered: true, busy: false };
    const scene = new CoveredScene({ isCovered: () => state.covered, isBusy: () => state.busy });
    const drawnIn = seconds => {
        const before = ticker.drawn;
        for (let i = 0; i < seconds * 4; i++) { now += 250; t.mock.timers.tick(250); }
        return ticker.drawn - before;
    };
    scene.start();
    assert.equal(drawnIn(2), 8);
    assert.deepEqual([ticker.started, ticker.autoStart, classes.size], [false, false, 1]);
    state.busy = true;
    assert.equal(drawnIn(4), 2);
    state.covered = false;
    assert.equal(drawnIn(1), 0);
    assert.deepEqual([ticker.started, ticker.autoStart, ticker.minFPS], [true, true, 10]);
    state.covered = true;
    drawnIn(1);
    scene.stop();
    assert.deepEqual([ticker.started, classes.size], [true, 0]);
});
