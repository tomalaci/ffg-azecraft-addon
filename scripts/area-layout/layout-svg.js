import { LINK_KINDS, PLAN, isOnDeck, overlapping } from "./layout-core.js";
import { boxScene, projectPointer } from "./box-view.js";
import { planViewBox } from "./plan-view.js";
import { typeOf } from "./room-types.js";

const escape = text => foundry.utils.escapeHTML(String(text));
const middle = room => [room.x + room.w / 2, room.y + room.h / 2];
const round = value => Math.round(value * 1000) / 1000;
const path = points => points.map(point => point.map(round).join()).join(" ");

const LABEL_SIZE = 0.75;
const SMALLEST_LABEL = 0.5;
const CHARACTER_WIDTH = 0.55;
const HANDLE = 0.7;
const BOX_LABEL_PIXELS = 14;
const LASER_PIXELS = 5;

function roomTitle(room, types, overlaps) {
    const remarks = [
        typeOf(types, room.type).label,
        ...(game.user.isGM && !room.shown ? ["hidden from players"] : []),
        ...(overlaps?.has(room.id) ? ["shares space with another room"] : [])
    ];
    return `<title>${escape(`${room.name} (${remarks.join(", ")})`)}</title>`;
}

const roomClasses = (room, { selected, linking }) => [
    selected === room.id ? "azal-on-room" : "",
    linking ? "azal-target" : "",
    room.shown ? "" : "azal-unshown"
].join(" ");

function planLabel(room, zoom) {
    const size = Math.min(LABEL_SIZE, (room.w - 0.3) / (room.name.length * CHARACTER_WIDTH));
    const [x, y] = middle(room);
    return size * zoom < SMALLEST_LABEL ? "" : `<text class="azal-label" x="${x}" y="${y}" font-size="${round(size)}">${escape(room.name)}</text>`;
}

function planRoom(room, state, overlaps) {
    const handle = state.selected === room.id && state.activeTool === "rooms";
    return `<g class="azal-room ${roomClasses(room, state)} ${overlaps.has(room.id) ? "azal-overlap" : ""}" data-room="${room.id}" style="--c: ${typeOf(state.types, room.type).color}">
        ${roomTitle(room, state.types, overlaps)}
        <rect x="${room.x}" y="${room.y}" width="${room.w}" height="${room.h}"/>
        ${handle ? `<rect class="azal-handle" data-handle x="${room.x + room.w - HANDLE / 2}" y="${room.y + room.h - HANDLE / 2}" width="${HANDLE}" height="${HANDLE}"/>` : ""}
    </g>`;
}

export function planSvg(state) {
    const { layout, deck, draft } = state;
    const here = layout.rooms.filter(room => isOnDeck(room, deck));
    const below = layout.rooms.filter(room => !isOnDeck(room, deck) && isOnDeck(room, deck - 1));
    const overlaps = game.user.isGM ? overlapping(layout) : new Set();
    const rooms = new Map(here.map(room => [room.id, room]));
    const links = layout.links.filter(link => rooms.has(link.a) && rooms.has(link.b)).map(link => {
        const [[x1, y1], [x2, y2]] = [middle(rooms.get(link.a)), middle(rooms.get(link.b))];
        return `<line class="azal-link azal-link--${link.kind}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><title>${LINK_KINDS[link.kind].label}</title></line>`;
    });
    return {
        viewBox: planViewBox(state.planView),
        html: `<defs><pattern id="azal-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1"/></pattern></defs>
        <rect class="azal-sheet" width="${PLAN.width}" height="${PLAN.height}" fill="url(#azal-grid)"/>
        ${below.map(room => `<rect class="azal-below" x="${room.x}" y="${room.y}" width="${room.w}" height="${room.h}"/>`).join("")}
        ${here.map(room => planRoom(room, state, overlaps)).join("")}
        ${links.join("")}
        ${here.map(room => planLabel(room, state.planView.zoom)).join("")}
        ${draft ? `<rect class="azal-draft" x="${draft.x}" y="${draft.y}" width="${draft.w}" height="${draft.h}"/>` : ""}
        <g data-azal-lasers></g>`
    };
}

const unitsPerPixel = (width, height, screen) => Math.max(width / screen.width, height / screen.height);

export function boxSvg(state) {
    const { layout, boxView, deck: currentDeck, types } = state;
    const scene = boxScene(layout, boxView);
    const [across, down] = scene.reach.map(reach => reach / boxView.zoom);
    const [x, y] = boxView.offset;
    const label = round(BOX_LABEL_PIXELS * unitsPerPixel(across * 2, down * 2, state.screen));
    const decks = scene.decks.map(deck => {
        const [left, top] = deck.corners.toSorted((a, b) => a[0] - b[0])[0];
        return `<g class="azal-deck ${deck.index === currentDeck ? "azal-deck--on" : ""}"><polygon points="${path(deck.corners)}"/>
            <text x="${round(left)}" y="${round(top + label)}" font-size="${label}">${escape(deck.name)}</text></g>`;
    });
    const boxes = scene.boxes.map(({ room, faces }) => `<g class="azal-box ${roomClasses(room, state)}" data-room="${room.id}" style="--c: ${typeOf(types, room.type).color}">
        ${roomTitle(room, types)}${faces.map(face => `<polygon class="azal-face--${face.side}" data-side="${face.side}" points="${path(face.points)}"/>`).join("")}</g>`);
    const links = scene.links.map(({ kind, from, to }) => `<line class="azal-link azal-link--${kind}" x1="${round(from[0])}" y1="${round(from[1])}" x2="${round(to[0])}" y2="${round(to[1])}"/>`);
    const labels = scene.boxes.filter(({ room }) => isOnDeck(room, currentDeck))
        .map(box => `<text class="azal-label" x="${round(box.label[0])}" y="${round(box.label[1])}" font-size="${label}">${escape(box.room.name)}</text>`);
    return {
        viewBox: [x - across, y - down, across * 2, down * 2].map(round).join(" "),
        html: [...decks, ...boxes, ...links, ...labels, "<g data-azal-lasers></g>"].join("")
    };
}

export function laserSvg(pointers, { tab, layout, deck, boxView, screen, viewBox }) {
    const size = LASER_PIXELS * unitsPerPixel(viewBox.width, viewBox.height, screen);
    return pointers.filter(pointer => tab === "box" || pointer.deck === deck).map(pointer => {
        const [x, y] = tab === "plan" ? [pointer.x, pointer.y] : projectPointer(layout, boxView, pointer);
        const user = game.users.get(pointer.userId);
        return `<g class="azal-laser" style="--p: ${escape(user?.color?.css ?? "#ffffff")}" transform="translate(${round(x)} ${round(y)})">
            <circle class="azal-laser-glow" r="${round(size * 2.4)}"/><circle r="${round(size)}"/>
            ${user?.isSelf ? "" : `<text x="${round(size * 3)}" font-size="${round(size * 3.4)}">${escape(user?.name ?? "")}</text>`}</g>`;
    }).join("");
}

export function elsewhereHtml(pointers, { tab, layout, deck }) {
    if (tab !== "plan") return "";
    return pointers.filter(pointer => pointer.deck !== deck).map(pointer => `<button type="button" data-action="showDeck" data-deck="${pointer.deck}">
        <i class="fa-solid fa-location-crosshairs" inert></i> ${escape(game.users.get(pointer.userId)?.name ?? "")} is pointing at ${escape(layout.decks[pointer.deck].name)}</button>`).join("");
}
