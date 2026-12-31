/**
 * Market: pure helpers (unit-tested). The Market lists what the world has (Items and vehicle Actors)
 * with their price and rarity; nothing here comes from the books.
 */

import { categoryInfo, categoryOf, categoryOrder } from "./market-categories.js";

/** What the Market lists, in the order of the type filter. `doc` is the Foundry document class name. */
export const MARKET_TYPES = Object.freeze({
    weapon: { label: "Weapon", plural: "Weapons", icon: "fa-solid fa-gun", doc: "Item" },
    armour: { label: "Armour", plural: "Armour", icon: "fa-solid fa-shield-halved", doc: "Item" },
    gear: { label: "Gear", plural: "Gear", icon: "fa-solid fa-toolbox", doc: "Item" },
    itemattachment: { label: "Attachment", plural: "Attachments", icon: "fa-solid fa-puzzle-piece", doc: "Item" },
    vehicle: { label: "Vehicle", plural: "Vehicles", icon: "fa-solid fa-shuttle-space", doc: "Actor" },
    shipweapon: { label: "Vehicle weapon", plural: "Vehicle weapons", icon: "fa-solid fa-burst", doc: "Item" },
    shipattachment: { label: "Vehicle attachment", plural: "Vehicle attachments", icon: "fa-solid fa-gears", doc: "Item" }
});

/** Columns that sort, and how. */
export const SORT_KEYS = Object.freeze(["name", "type", "price", "rarity", "hardpoints", "encumbrance", "folder"]);

const RARITY_DIFFICULTY = [
    [1, "Simple", 0],
    [3, "Easy", 1],
    [5, "Average", 2],
    [7, "Hard", 3],
    [9, "Daunting", 4],
    [Infinity, "Formidable", 5]
];

/** The check to find an item of a rarity: { label, dice } (Formidable above 10, upgraded once per point beyond). */
export function rarityDifficulty(rarity) {
    const value = Math.max(0, Math.round(Number(rarity) || 0));
    const [, label, dice] = RARITY_DIFFICULTY.find(([max]) => value <= max);
    return { label, dice, upgrades: Math.max(0, value - 10) };
}

/** The rarity guide shown in the Market (game numbers; the wording is ours). */
export const RARITY_GUIDE = Object.freeze({
    find: "Finding an item takes a Negotiation check (Streetwise on the black market, or a fitting Knowledge), its difficulty set by the item's rarity. The GM always decides whether something is on sale at all.",
    levels: [
        { range: "0–1", label: "Simple", dice: 0, note: "everyday things" },
        { range: "2–3", label: "Easy", dice: 1, note: "common tools and electronics" },
        { range: "4–5", label: "Average", dice: 2, note: "cars, civilian sidearms" },
        { range: "6–7", label: "Hard", dice: 3, note: "high-end tech, explosives" },
        { range: "8–9", label: "Daunting", dice: 4, note: "military hardware" },
        { range: "10+", label: "Formidable", dice: 5, note: "strategic military assets; upgrade once per point above 10" }
    ],
    modifiers: [
        { value: "−1", note: "consumer economy, major city or trade hub (each)" },
        { value: "+0", note: "mid-sized city, civilised place" },
        { value: "+1", note: "rural place, or a state-run economy" },
        { value: "+2", note: "frontier, or laws against owning it" },
        { value: "+3", note: "active war zone" },
        { value: "+4", note: "post-disaster wasteland" }
    ],
    selling: "Selling takes the same check: ¼ of the price on a success, ½ with 2 successes, ¾ with 3 or more. Trading somewhere the item is rarer multiplies the price first: ×2 for +2 rarity, ×3 for +3, ×4 for +4 or more."
});

const number = value => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
};

const MELEE = /^(melee|brawl)/i;

/** A short line of the stats that matter when shopping. */
export function statsSummary(type, system = {}) {
    const parts = [];
    const add = (label, value) => {
        if (value !== undefined && value !== null && value !== "") parts.push(`${label} ${value}`);
    };
    switch (type) {
        case "weapon": {
            const damage = number(system.damage?.value);
            parts.push(system.skill?.value ?? "");
            add("Dam", MELEE.test(system.skill?.value ?? "") ? `+${damage}` : damage);
            add("Crit", number(system.crit?.value) || "–");
            add("Range", system.range?.value);
            parts.push(qualitiesText(system.itemmodifier));
            break;
        }
        case "armour":
            add("Def", number(system.defence?.value));
            add("Soak", number(system.soak?.value));
            break;
        case "itemattachment":
            if (system.type && system.type !== "all") parts.push(`for ${system.type}`);
            break;
        case "shipweapon": {
            const arcs = Object.entries(system.firingarc ?? {}).filter(([, on]) => on).map(([arc]) => arc);
            add("Dam", number(system.damage?.value));
            add("Crit", number(system.crit?.value) || "–");
            add("Range", system.range?.value);
            if (arcs.length) parts.push(arcs.join("/"));
            parts.push(qualitiesText(system.itemmodifier));
            break;
        }
        case "vehicle": {
            const stats = system.stats ?? {};
            add("Sil", number(stats.silhouette?.value));
            add("Speed", number(stats.speed?.max ?? stats.speed?.value));
            add("Handling", number(stats.handling?.value));
            add("Armour", number(stats.armour?.value));
            add("HT", number(stats.hullTrauma?.max));
            add("SS", number(stats.systemStrain?.max));
            break;
        }
        default:
            break;
    }
    return parts.filter(Boolean).join(" · ");
}

/**
 * Hard points, for what has them: the room for attachments on a weapon, armour or vehicle, or what an
 * attachment takes up. Null for anything else.
 */
export function hardpointsOf(type, system = {}) {
    if (type === "gear") return null;
    return number(type === "vehicle" ? system.stats?.customizationHardPoints?.value : system.hardpoints?.value);
}

/** Whether a type takes up hard points rather than offering them. */
export const usesHardpoints = type => type === "itemattachment" || type === "shipattachment";

/**
 * A Market row from a document's plain data: { uuid, type, name, img, system, folder, category, note },
 * where `category` is the GM's choice, if any, and `note` a few words on what the stats don't show. Vehicles keep price and rarity under system.stats.
 */
export function marketEntry({ uuid, type, name, img, system = {}, folder = "", category = "", note = "" }) {
    const vehicle = type === "vehicle";
    const price = number(vehicle ? system.stats?.cost?.value : system.price?.value);
    const rarityData = vehicle ? system.stats?.rarity : system.rarity;
    const encumbrance = vehicle ? number(system.stats?.encumbrance?.max) : number(system.encumbrance?.value);
    return {
        uuid,
        type,
        category: categoryOf({ type, name, folder, system, chosen: category }),
        name: String(name ?? ""),
        img: img ?? "",
        price,
        rarity: number(rarityData?.value),
        restricted: Boolean(rarityData?.isrestricted),
        hardpoints: hardpointsOf(type, system),
        encumbrance,
        folder: String(folder ?? ""),
        stats: [statsSummary(type, system), note].filter(Boolean).join(" · ")
    };
}

/** Default filters: everything priced, cheapest first. */
export function defaultFilters() {
    return { query: "", types: [], categories: [], rarityMin: null, rarityMax: null, priceMin: null, priceMax: null, restricted: "any", unpriced: false, folder: "" };
}

const blank = value => value === null || value === undefined || value === "" || Number.isNaN(Number(value));

/** Rows that pass the filters. Categories ("type:key") narrow only the types they belong to. The query matches any word in the name, stats, folder or category. */
export function filterEntries(entries, filters = defaultFilters()) {
    const words = String(filters.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const types = new Set(filters.types ?? []);
    const categories = new Set(filters.categories ?? []);
    const narrowed = new Set([...categories].map(id => id.split(":")[0]));
    return entries.filter(entry => {
        if (narrowed.has(entry.type) && !categories.has(`${entry.type}:${entry.category}`)) return false;
        if (types.size && !types.has(entry.type)) return false;
        if (!filters.unpriced && entry.price <= 0) return false;
        if (!blank(filters.rarityMin) && entry.rarity < Number(filters.rarityMin)) return false;
        if (!blank(filters.rarityMax) && entry.rarity > Number(filters.rarityMax)) return false;
        if (!blank(filters.priceMin) && entry.price < Number(filters.priceMin)) return false;
        if (!blank(filters.priceMax) && entry.price > Number(filters.priceMax)) return false;
        if (filters.restricted === "only" && !entry.restricted) return false;
        if (filters.restricted === "hide" && entry.restricted) return false;
        if (filters.folder && entry.folder !== filters.folder && !entry.folder.startsWith(`${filters.folder} › `)) return false;
        if (!words.length) return true;
        const text = `${entry.name} ${entry.stats} ${entry.folder} ${MARKET_TYPES[entry.type]?.label ?? ""} ${categoryInfo(entry.type, entry.category)?.plural ?? ""}`.toLowerCase();
        return words.every(word => text.includes(word));
    });
}

const TYPE_ORDER = Object.keys(MARKET_TYPES);

/** Sorted copy; ties fall back to the name. Entries without hard points come last either way. */
export function sortEntries(entries, key = "price", direction = "asc") {
    if (key === "hardpoints" && entries.some(entry => entry.hardpoints === null)) {
        const has = entries.filter(entry => entry.hardpoints !== null);
        return [...sortEntries(has, key, direction), ...sortEntries(entries.filter(entry => entry.hardpoints === null), "name")];
    }
    const sign = direction === "desc" ? -1 : 1;
    const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
    const compare = {
        name: byName,
        type: (a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || categoryOrder(a.type, a.category) - categoryOrder(b.type, b.category),
        price: (a, b) => a.price - b.price,
        rarity: (a, b) => a.rarity - b.rarity,
        hardpoints: (a, b) => a.hardpoints - b.hardpoints,
        encumbrance: (a, b) => a.encumbrance - b.encumbrance,
        folder: (a, b) => a.folder.localeCompare(b.folder, undefined, { sensitivity: "base" })
    }[key] ?? byName;
    return [...entries].sort((a, b) => sign * compare(a, b) || byName(a, b));
}

const escapeHtml = text => String(text ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A price list as journal page HTML (the page shows its own title): one table per type, rows in the given order, names linked. */
export function priceListHtml(entries, { note = "" } = {}) {
    const groups = new Map();
    for (const entry of entries) {
        if (!groups.has(entry.type)) groups.set(entry.type, []);
        groups.get(entry.type).push(entry);
    }
    const sections = TYPE_ORDER.filter(type => groups.has(type)).map(type => {
        const rows = groups.get(type).map(entry => `<tr><td>@UUID[${entry.uuid}]{${escapeHtml(entry.name).replace(/[{}[\]]/g, "")}}</td>`
            + `<td>${entry.price.toLocaleString("en-US")}</td><td>${entry.rarity}${entry.restricted ? " (R)" : ""}</td><td>${entry.hardpoints ?? "–"}</td><td>${escapeHtml(entry.stats)}</td></tr>`).join("");
        return `<h2>${MARKET_TYPES[type].plural}</h2><table><thead><tr><th>Name</th><th>Price</th><th>Rarity</th><th>HP</th><th>Stats</th></tr></thead><tbody>${rows}</tbody></table>`;
    });
    return `${note ? `<p>${escapeHtml(note)}</p>` : ""}${sections.join("")}`;
}

/** Qualities without a rating (their stored rank is meaningless). */
const RANKLESS = new Set(["auto-fire", "autofire", "inferior", "knockdown", "stun damage", "sunder", "superior", "reinforced", "personal scale", "ion"]);

/** An item's qualities (system.itemmodifier) as "Pierce 2, Auto-fire"; "(active)/(passive)" tags dropped. */
export function qualitiesText(modifiers = []) {
    return (Array.isArray(modifiers) ? modifiers : [])
        .map(mod => {
            const name = String(mod?.name ?? "").replace(/\s*\((active|passive)\)\s*$/i, "").trim();
            if (!name) return "";
            const rank = Number(mod?.system?.rank_current ?? mod?.system?.rank);
            return RANKLESS.has(name.toLowerCase()) || !(rank > 0) ? name : `${name} ${rank}`;
        })
        .filter(Boolean)
        .join(", ");
}
