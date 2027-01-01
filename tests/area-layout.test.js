import { test } from "node:test";
import assert from "node:assert/strict";

import { PLAN, changeRoom, draggedRect, normalizeLayout, overlapping, removeDeck, removeRoom, squaresOf, toggleLink } from "../scripts/area-layout/layout-core.js";
import { backToFront, boxScene, makeProjection } from "../scripts/area-layout/box-view.js";
import { placementData, roomPlan, snapToDoors } from "../scripts/area-layout/room-plan.js";

const room = (id, x, y, w, h, more) => ({ id, name: id, x, y, w, h, deck: 0, ...more });
const layoutOf = (rooms, links = [], decks = 1) => normalizeLayout({ name: "Test", decks: Array(decks).fill({}), rooms, links });

test("an imported layout is cleaned: sizes fit the plan, broken and double links go", () => {
    const layout = normalizeLayout({
        rooms: [room("a", 999, -5, 999, 2, { type: "nonsense", deck: 9 }), room("a", 0, 0, 1, 1), room("b", 0, 0, 2, 2), room("<b>", 0, 0, 1, 1), null],
        links: [{ id: "1", a: "a", b: "b" }, { id: "2", a: "b", b: "a" }, { id: "3", a: "a", b: "gone" }, { id: "4", a: "a", b: "a" }]
    });
    assert.deepEqual(layout.rooms.map(r => r.id), ["a", "b"]);
    assert.deepEqual([layout.rooms[0].x, layout.rooms[0].y, layout.rooms[0].w], [0, 0, PLAN.width]);
    assert.deepEqual([layout.rooms[0].type, layout.rooms[0].deck], ["general", 0]);
    assert.deepEqual(layout.links, [{ id: "1", a: "a", b: "b", kind: "door" }]);
    assert.equal(normalizeLayout(null).decks.length, 1);
    assert.deepEqual(normalizeLayout(layout), layout);
});

test("removing a room removes its links, removing a deck its rooms; higher decks move down and tall rooms shrink", () => {
    const layout = layoutOf([room("a", 0, 0, 2, 2), room("b", 5, 0, 2, 2, { deck: 1 }), room("c", 9, 0, 2, 2, { deck: 2 }), room("tall", 20, 0, 2, 2, { span: 3 })], [{ id: "l", a: "a", b: "c" }], 3);
    assert.equal(removeRoom(layout, "a").links.length, 0);
    const fewer = removeDeck(layout, 1);
    assert.deepEqual(fewer.rooms.map(r => [r.id, r.deck, r.span]), [["a", 0, 1], ["c", 1, 1], ["tall", 0, 2]]);
});

test("linking twice removes the link; rooms on different decks get a lift", () => {
    const layout = layoutOf([room("a", 0, 0, 2, 2), room("b", 2, 0, 2, 2), room("up", 0, 0, 2, 2, { deck: 1 })], [], 2);
    const linked = toggleLink(layout, "a", "b", "1");
    assert.equal(linked.links[0].kind, "door");
    assert.equal(toggleLink(linked, "b", "a", "2").links.length, 0);
    assert.equal(toggleLink(layout, "a", "up", "3").links[0].kind, "lift");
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
    assert.deepEqual(scene.boxes.map(b => b.id).sort(), ["b", "tall"]);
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
    assert.deepEqual(squaresOf(changeRoom(layout, "a", { cols: 20 }).rooms[0]), { cols: 20, rows: 8 });
});

const pair = layoutOf([room("a", 0, 0, 3, 3), room("b", 3, 0, 4, 3), room("c", 0, 3, 3, 2)], [{ id: "ab", a: "a", b: "b" }, { id: "ac", a: "a", b: "c", kind: "open" }]);

test("doorways face the linked room", () => {
    assert.deepEqual(roomPlan(pair, "a").doors, [{ link: "ab", kind: "door", side: "east", cell: 3 }, { link: "ac", kind: "open", side: "south", cell: 3 }]);
    assert.equal(roomPlan(pair, "b").doors[0].side, "west");
});

test("several links on one side never share a square, and a full side drops the rest", () => {
    const others = [0, 1, 2].map(i => room(`o${i}`, 5, 0, 2, 2));
    const layout = layoutOf([room("a", 0, 0, 1, 1), ...others], others.map((o, i) => ({ id: `l${i}`, a: "a", b: o.id })));
    assert.deepEqual(roomPlan(layout, "a").doors.map(d => d.cell).sort(), [0, 1]);
});

const wallLength = walls => walls.reduce((sum, { c: [x1, y1, x2, y2] }) => sum + Math.abs(x2 - x1) + Math.abs(y2 - y1), 0);

test("walls and doors together close the room, apart from open passages", () => {
    const { walls, drawing } = placementData(roomPlan(pair, "a"), { x: 100, y: 200, size: 100, layoutId: "L" });
    assert.equal(wallLength(walls), 2400 - 100);
    assert.deepEqual(walls.find(w => w.door).c, [700, 500, 700, 600]);
    assert.deepEqual([drawing.shape.width, drawing.shape.height], [600, 600]);
});

test("a linked room snaps so that the doorways meet, and then shares the door", () => {
    const first = placementData(roomPlan(pair, "a"), { x: 0, y: 0, size: 100, layoutId: "L" });
    const doors = first.walls.filter(w => w.door).map(w => ({ c: w.c, ...w.flags["ffg-azecraft-addon"].areaLayout }));
    const plan = roomPlan(pair, "b");
    const origin = snapToDoors(plan, { x: 700, y: 100 }, 100, doors);
    assert.deepEqual(origin, { x: 600, y: 0 });
    const second = placementData(plan, { ...origin, size: 100, layoutId: "L" }, doors);
    assert.deepEqual(second.shared, ["ab"]);
    assert.equal(second.walls.filter(w => w.door).length, 0);
    assert.deepEqual(snapToDoors(plan, { x: 2000, y: 0 }, 100, doors), { x: 2000, y: 0 });
});

test("a blocked link makes a locked door", () => {
    const layout = layoutOf([room("a", 0, 0, 1, 1), room("b", 1, 0, 1, 1)], [{ id: "x", a: "a", b: "b", kind: "blocked" }]);
    assert.equal(placementData(roomPlan(layout, "a"), { x: 0, y: 0, size: 50, layoutId: "L" }).walls.find(w => w.door).ds, 2);
});
