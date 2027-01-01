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

export function boxScene(layout, { yaw, pitch, spread = 1, hidden = new Set() }) {
    const rooms = layout.rooms.filter(room => Array.from({ length: room.span }, (_, i) => room.deck + i).some(deck => !hidden.has(deck)));
    const all = layout.rooms.length ? layout.rooms : [{ x: 0, y: 0, w: 10, h: 10, deck: 0, span: 1 }];
    const left = Math.min(...all.map(r => r.x));
    const right = Math.max(...all.map(r => r.x + r.w));
    const top = Math.min(...all.map(r => r.y));
    const bottom = Math.max(...all.map(r => r.y + r.h));
    const center = [(left + right) / 2, (top + bottom) / 2];
    const height = (layout.decks.length - 1) * DECK_HEIGHT * spread + ROOM_HEIGHT;

    const turn = makeProjection({ yaw, pitch });
    const project = ([x, y, z]) => turn([x, y, z - height / 2]);
    const boxes = new Map(rooms.map(room => [room.id, boxOf(room, spread, center)]));
    const frame = z => [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => project([x - center[0], y - center[1], z]));

    const outline = [...frame(0), ...frame(height)];
    const reach = axis => Math.max(...outline.map(point => Math.abs(point[axis]))) + 1;

    return {
        reach: [reach(0), reach(1)],
        decks: layout.decks.map((deck, index) => ({ index, name: deck.name, corners: frame(index * DECK_HEIGHT * spread) })).filter(deck => !hidden.has(deck.index)),
        boxes: backToFront([...boxes.values()], { yaw, pitch }).map(box => ({
            id: box.room.id,
            type: box.room.type,
            name: box.room.name,
            faces: facesOf(box, { yaw }).map(face => ({ side: face.side, points: face.corners.map(project) })),
            label: project([(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, box.max[2]])
        })),
        links: layout.links.filter(link => boxes.has(link.a) && boxes.has(link.b))
            .map(link => ({ id: link.id, kind: link.kind, from: project(middle(boxes.get(link.a))), to: project(middle(boxes.get(link.b))) }))
    };
}
