/**
 * Market: what it lists and for whom. The world settings (hidden folders and entries; open to players)
 * and the flags the Market reads from documents live here, so every view applies the same rules.
 */

import { MARKET_TYPES } from "./market-core.js";

const MODULE_ID = "ffg-azecraft-addon";
/** Ids of the folders, and of the single items and vehicles, hidden from players. */
const HIDDEN_SETTING = "marketHiddenFolders";
const OPEN_SETTING = "marketOpen";
/**
 * On what was bought as something of its own or fitted onto something: { character }. The Market does not
 * list bought vehicles, and only bought parts and vehicles can be sold (market-sell.js): what came with
 * an item is in its price already.
 */
export const BOUGHT_FLAG = "marketBought";

export function hiddenIds() {
    const stored = game.settings.get(MODULE_ID, HIDDEN_SETTING);
    return new Set(Array.isArray(stored) ? stored : []);
}

/** Hide a folder or a single entry from players, or show it again (GM). */
export function toggleHidden(id) {
    const hidden = hiddenIds();
    if (!hidden.delete(id)) hidden.add(id);
    return game.settings.set(MODULE_ID, HIDDEN_SETTING, [...hidden]);
}

/** Whether a document is hidden itself, or sits in a hidden folder (or below one). */
export function inHidden(doc, hidden = hiddenIds()) {
    if (hidden.has(doc.id)) return true;
    for (let f = doc.folder; f; f = f.folder) if (hidden.has(f.id)) return true;
    return false;
}

/** Whether a user may see a world document in the Market window. */
export function isVisibleTo(doc, user) {
    return user.isGM || !inHidden(doc);
}

/** Whether the Market lists a document at all: a world item or vehicle that nobody has bought. */
export function isMarketDocument(doc) {
    return MARKET_TYPES[doc.type]?.doc === doc.documentName && !doc.parent && !doc.pack && !doc.getFlag(MODULE_ID, BOUGHT_FLAG);
}

export function isForSale(doc, user) {
    return isMarketDocument(doc) && isVisibleTo(doc, user);
}

/** Whether players can buy and sell. */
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
