import { MARKET_TYPES } from "./market-core.js";

const MODULE_ID = "ffg-azecraft-addon";
const HIDDEN_SETTING = "marketHiddenFolders";
const OPEN_SETTING = "marketOpen";
export const BOUGHT_FLAG = "marketBought";

export function hiddenIds() {
    const stored = game.settings.get(MODULE_ID, HIDDEN_SETTING);
    return new Set(Array.isArray(stored) ? stored : []);
}

export function toggleHidden(id) {
    const hidden = hiddenIds();
    if (!hidden.delete(id)) hidden.add(id);
    return game.settings.set(MODULE_ID, HIDDEN_SETTING, [...hidden]);
}

export function inHidden(doc, hidden = hiddenIds()) {
    if (hidden.has(doc.id)) return true;
    for (let f = doc.folder; f; f = f.folder) if (hidden.has(f.id)) return true;
    return false;
}

export function isVisibleTo(doc, user) {
    return user.isGM || !inHidden(doc);
}

export function isMarketDocument(doc) {
    return MARKET_TYPES[doc.type]?.doc === doc.documentName && !doc.parent && !doc.pack && !doc.getFlag(MODULE_ID, BOUGHT_FLAG);
}

export function isForSale(doc, user) {
    return isMarketDocument(doc) && isVisibleTo(doc, user);
}

export function shopOpen() {
    return game.settings.get(MODULE_ID, OPEN_SETTING);
}

export function toggleOpen() {
    return game.settings.set(MODULE_ID, OPEN_SETTING, !shopOpen());
}

export function initListing(onChange) {
    game.settings.register(MODULE_ID, HIDDEN_SETTING, {
        name: "Market: folders and entries hidden from players",
        scope: "world",
        config: false,
        type: Array,
        default: [],
        onChange
    });
    game.settings.register(MODULE_ID, OPEN_SETTING, {
        name: "Market: players can buy and sell",
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        onChange
    });
}
