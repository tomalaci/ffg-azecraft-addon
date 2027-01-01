import { NAME_MAX, cleanId, list, text, uniqueById } from "./layout-core.js";

const MODULE_ID = "ffg-azecraft-addon";
const SETTING = "areaLayoutRoomTypes";
const NO_TYPE = Object.freeze({ id: "", label: "No type", color: "#8aa4b8" });
export const MAX_TYPES = 40;

const DEFAULT_TYPES = [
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

export function normalizeTypes(raw) {
    return uniqueById(list(raw).map(type => cleanId(type?.id) && {
        id: type.id,
        label: text(type.label, NAME_MAX) || "Room type",
        color: /^#[\da-f]{6}$/i.test(type.color) ? type.color : NO_TYPE.color
    })).slice(0, MAX_TYPES);
}

export const typeOf = (types, id) => types.find(type => type.id === id) ?? NO_TYPE;

export const typesIn = (types, layout) => types.filter(type => layout.rooms.some(room => room.type === type.id));

export const roomTypes = () => normalizeTypes(game.settings.get(MODULE_ID, SETTING));

let saving = Promise.resolve();

/** `change` gets the types as they are once every earlier change is stored, so quick edits don't undo each other. */
export function changeTypes(change) {
    const saved = saving.then(() => game.settings.set(MODULE_ID, SETTING, normalizeTypes(change(roomTypes()))));
    saving = saved.catch(() => {});
    return saved;
}

export function addMissingTypes(imported) {
    return changeTypes(types => [...types, ...normalizeTypes(imported).filter(type => !types.some(known => known.id === type.id))]);
}

export function registerRoomTypes(onChange) {
    game.settings.register(MODULE_ID, SETTING, {
        name: "Area layouts: room types",
        scope: "world",
        config: false,
        type: Array,
        default: DEFAULT_TYPES,
        onChange
    });
}
