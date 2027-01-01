import { NAME_MAX, cleanId, text, uniqueById } from "./clean.js";

export const MAX_TYPES = 40;
export const LINES = Object.freeze({ solid: "Solid line", thick: "Thick line", dashed: "Dashed line", dotted: "Dotted line" });
export const PASSAGES = Object.freeze({ door: "Door", locked: "Locked door", open: "Gap without a door" });

const DEFAULT_ROOM_TYPES = [
    { id: "general", label: "General", color: "#8aa4b8" },
    { id: "corridor", label: "Corridor", color: "#5f7486" },
    { id: "dock", label: "Dock", color: "#4fb3ff" },
    { id: "living", label: "Living", color: "#6fd08c" },
    { id: "medical", label: "Medical", color: "#5fe0d8" },
    { id: "command", label: "Command", color: "#ffc857" },
    { id: "works", label: "Works", color: "#ff9d42" },
    { id: "lab", label: "Lab", color: "#b48cff" },
    { id: "danger", label: "Danger", color: "#ff5d5d" }
];

const DEFAULT_LINK_TYPES = [
    { id: "door", label: "Door", color: "#eef6fb", line: "solid", passage: "door" },
    { id: "open", label: "Open passage", color: "#eef6fb", line: "dotted", passage: "open" },
    { id: "climb", label: "Climbable passage", color: "#72d4ff", line: "solid", passage: "door" },
    { id: "mechanical", label: "Mechanical passage", color: "#ffc857", line: "thick", passage: "door" },
    { id: "blocked", label: "Blocked or locked", color: "#ff5d5d", line: "dashed", passage: "locked" }
];

const NO_ROOM_TYPE = Object.freeze({ id: "", label: "No type", color: "#8aa4b8" });
const NO_LINK_TYPE = Object.freeze({ id: "", label: "No type", color: "#8aa4b8", line: "solid", passage: "door" });

const known = (choices, value, fallback) => (Object.hasOwn(choices, value) ? value : fallback);

const cleanType = (raw, none) => ({
    id: raw.id,
    label: text(raw.label, NAME_MAX) || "Unnamed",
    color: /^#[\da-f]{6}$/i.test(raw.color) ? raw.color : none.color
});

const cleanTypes = (raw, defaults, clean) => uniqueById((Array.isArray(raw) ? raw : defaults).map(type => cleanId(type?.id) && clean(type))).slice(0, MAX_TYPES);

export const normalizeRoomTypes = raw => cleanTypes(raw, DEFAULT_ROOM_TYPES, type => cleanType(type, NO_ROOM_TYPE));

export const normalizeLinkTypes = raw => cleanTypes(raw, DEFAULT_LINK_TYPES, type => ({
    ...cleanType(type, NO_LINK_TYPE),
    line: known(LINES, type.line, NO_LINK_TYPE.line),
    passage: known(PASSAGES, type.passage, NO_LINK_TYPE.passage)
}));

export const roomTypeOf = (layout, room) => layout.types.find(type => type.id === room.type) ?? NO_ROOM_TYPE;
export const linkTypeOf = (layout, link) => layout.linkTypes.find(type => type.id === link.kind) ?? NO_LINK_TYPE;
