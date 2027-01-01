import { normalizeLayout } from "./layout-core.js";

const MODULE_ID = "ffg-azecraft-addon";
const LAYOUT_FLAG = "areaLayout";
const FOLDER_FLAG = "areaLayoutFolder";
const FOLDER_NAME = "Area Layouts";

export const isLayout = entry => Boolean(entry?.getFlag(MODULE_ID, LAYOUT_FLAG));

export function layouts() {
    return game.journal.filter(entry => entry.isOwner && isLayout(entry)).sort((a, b) => a.name.localeCompare(b.name));
}

export function readLayout(entry) {
    return normalizeLayout({ ...entry.getFlag(MODULE_ID, LAYOUT_FLAG), name: entry.name });
}

async function layoutFolder() {
    return game.folders.find(folder => folder.type === "JournalEntry" && folder.getFlag(MODULE_ID, FOLDER_FLAG))
        ?? Folder.implementation.create({ name: FOLDER_NAME, type: "JournalEntry", color: "#1b3a57", flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } } });
}

export async function createLayout(raw) {
    const { name, ...data } = normalizeLayout(raw);
    const folder = await layoutFolder();
    return JournalEntry.implementation.create({
        name,
        folder: folder.id,
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
        flags: { [MODULE_ID]: { [LAYOUT_FLAG]: data } }
    });
}

export function saveLayout(entry, layout) {
    const { name, ...data } = layout;
    return entry.update({ name, flags: { [MODULE_ID]: { [LAYOUT_FLAG]: data } } });
}
