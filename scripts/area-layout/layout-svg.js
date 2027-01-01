import { LINK_KINDS, PLAN, ROOM_TYPES, isOnDeck, overlapping } from "./layout-core.js";
import { boxScene } from "./box-view.js";

const escape = text => foundry.utils.escapeHTML(String(text));
const middle = room => [room.x + room.w / 2, room.y + room.h / 2];
const round = value => Math.round(value * 1000) / 1000;
const path = points => points.map(point => point.map(round).join()).join(" ");

const LABEL_SIZE = 0.75;
const CHARACTER_WIDTH = 0.55;

function planLabel(room) {
    const size = Math.min(LABEL_SIZE, (room.w - 0.3) / (room.name.length * CHARACTER_WIDTH));
    const [x, y] = middle(room);
    return size < 0.4 ? "" : `<text x="${x}" y="${y}" font-size="${round(size)}">${escape(room.name)}</text>`;
}

function planRoom(room, { selected, linking, overlaps }) {
    const classes = ["azal-room", selected === room.id ? "azal-room--on" : "", linking ? "azal-room--target" : "", overlaps.has(room.id) ? "azal-room--overlap" : ""];
    return `<g class="${classes.join(" ")}" data-room="${room.id}" style="--c: ${ROOM_TYPES[room.type].color}">
        <title>${escape(room.name)}${overlaps.has(room.id) ? " (shares space with another room)" : ""}</title>
        <rect x="${room.x}" y="${room.y}" width="${room.w}" height="${room.h}"/>${planLabel(room)}
        ${selected === room.id ? `<rect class="azal-handle" data-handle x="${room.x + room.w - 0.55}" y="${room.y + room.h - 0.55}" width="0.7" height="0.7"/>` : ""}
    </g>`;
}

export function planSvg(layout, { deck, selected, linking, draft }) {
    const here = layout.rooms.filter(room => isOnDeck(room, deck));
    const below = layout.rooms.filter(room => !isOnDeck(room, deck) && isOnDeck(room, deck - 1));
    const overlaps = overlapping(layout);
    const rooms = new Map(here.map(room => [room.id, room]));
    const links = layout.links.filter(link => rooms.has(link.a) && rooms.has(link.b)).map(link => {
        const [[x1, y1], [x2, y2]] = [middle(rooms.get(link.a)), middle(rooms.get(link.b))];
        return `<line class="azal-link azal-link--${link.kind}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><title>${LINK_KINDS[link.kind].label}</title></line>`;
    });
    return `<defs><pattern id="azal-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1"/></pattern></defs>
        <rect class="azal-sheet" width="${PLAN.width}" height="${PLAN.height}" fill="url(#azal-grid)"/>
        ${below.map(room => `<rect class="azal-below" x="${room.x}" y="${room.y}" width="${room.w}" height="${room.h}"/>`).join("")}
        ${here.map(room => planRoom(room, { selected, linking, overlaps })).join("")}
        ${links.join("")}
        ${draft ? `<rect class="azal-draft" x="${draft.x}" y="${draft.y}" width="${draft.w}" height="${draft.h}"/>` : ""}`;
}

export function boxSvg(layout, view, { deck: currentDeck, selected, linking }) {
    const scene = boxScene(layout, view);
    const [across, down] = scene.reach.map(reach => reach / view.zoom);
    const label = round(Math.max(across, down) / 28);
    const decks = scene.decks.map(deck => {
        const [x, y] = deck.corners.toSorted((a, b) => a[0] - b[0])[0];
        return `<g class="azal-deck ${deck.index === currentDeck ? "azal-deck--on" : ""}"><polygon points="${path(deck.corners)}"/>
            <text x="${round(x)}" y="${round(y + label)}" font-size="${label}">${escape(deck.name)}</text></g>`;
    });
    const boxes = scene.boxes.map(box => `<g class="azal-box ${selected === box.id ? "azal-box--on" : ""} ${linking ? "azal-room--target" : ""}" data-room="${box.id}" style="--c: ${ROOM_TYPES[box.type].color}">
        <title>${escape(box.name)}</title>${box.faces.map(face => `<polygon class="azal-face--${face.side}" points="${path(face.points)}"/>`).join("")}</g>`);
    const links = scene.links.map(({ kind, from, to }) => `<line class="azal-link azal-link--${kind}" x1="${round(from[0])}" y1="${round(from[1])}" x2="${round(to[0])}" y2="${round(to[1])}"/>`);
    const named = new Set(layout.rooms.filter(room => isOnDeck(room, currentDeck)).map(room => room.id));
    const labels = scene.boxes.filter(box => named.has(box.id)).map(box => `<text class="azal-label" x="${round(box.label[0])}" y="${round(box.label[1])}" font-size="${label}">${escape(box.name)}</text>`);
    return { viewBox: [-across, -down, across * 2, down * 2].map(round).join(" "), html: [...decks, ...boxes, ...links, ...labels].join("") };
}
