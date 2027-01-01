/**
 * Market › Browse: every weapon, armour, gear, attachment, vehicle, vehicle weapon and vehicle
 * attachment in the world, with price, rarity and key stats; sortable and filterable, with a rarity
 * guide. Players buy entries for their character (market-shop.js) and sell what it owns
 * (market-sell.js). GMs can drag rows onto sheets, hide folders and single entries from players, and
 * export the list as a journal.
 *
 * Players see what the GMs have not hidden, and can open its sheet, including documents they have no
 * permission for (Foundry sends every world document to every client).
 */

import { MARKET_CATEGORIES, categoryInfo } from "./market-categories.js";
import { MARKET_TYPES, RARITY_GUIDE, SORT_KEYS, defaultFilters, filterEntries, marketEntry, rarityDifficulty, sortEntries, usesHardpoints } from "./market-core.js";
import { CATEGORY_FLAG, fillDetails, viewable } from "./market-details.js";
import { exportPriceList } from "./market-export.js";
import { hiddenIds, inHidden, initListing, isMarketDocument, shopOpen, toggleHidden, toggleOpen } from "./market-listing.js";
import { initBuying, openBuyDialog } from "./market-shop.js";
import { initSelling, openSellDialog } from "./market-sell.js";

const MODULE_ID = "ffg-azecraft-addon";
/** On an item: a few words for its stats column, such as an armour's special rule. */
const NOTE_FLAG = "marketNote";

/** Filters and sort order, kept while the window is closed (this client only). */
const state = { filters: defaultFilters(), sort: "price", direction: "asc" };

/** "Parent › Child" for a folder. */
function folderPath(folder) {
    const names = [];
    for (let f = folder; f; f = f.folder) names.unshift(f.name);
    return names.join(" › ");
}

function marketDocuments() {
    return [...game.items, ...game.actors].filter(isMarketDocument);
}

/** The rows this user sees. */
function marketEntries() {
    const hidden = hiddenIds();
    return marketDocuments()
        .filter(doc => game.user.isGM || !inHidden(doc, hidden))
        .map(doc => ({
            ...marketEntry({
                uuid: doc.uuid,
                type: doc.type,
                name: doc.name,
                img: doc.img,
                system: doc.system,
                folder: folderPath(doc.folder),
                category: doc.getFlag(MODULE_ID, CATEGORY_FLAG),
                note: doc.getFlag(MODULE_ID, NOTE_FLAG)
            }),
            id: doc.id,
            hiddenItself: game.user.isGM && hidden.has(doc.id),
            hidden: game.user.isGM && inHidden(doc, hidden),
            documentName: doc.documentName
        }));
}

/** Folders that hold something the Market lists for this user, as {id, path, hidden}, sorted by path. */
function marketFolders() {
    const hidden = hiddenIds();
    const seen = new Map();
    for (const doc of marketDocuments()) {
        if (!game.user.isGM && inHidden(doc, hidden)) continue;
        for (let f = doc.folder; f; f = f.folder) {
            const path = folderPath(f);
            if (!seen.has(path)) seen.set(path, { id: f.id, path, hidden: hidden.has(f.id) });
        }
    }
    return [...seen.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** What the template shows: every row. apply() then filters and sorts them and marks the active chips and column. */
export function marketContext(app) {
    const entries = marketEntries();
    app.marketRows = entries;
    const folders = marketFolders();
    const selected = folders.find(f => f.path === state.filters.folder);
    return {
        isGM: game.user.isGM,
        open: shopOpen(),
        canBuy: shopOpen() || game.user.isGM,
        filters: state.filters,
        types: Object.entries(MARKET_TYPES).map(([key, t]) => ({ key, ...t, count: entries.filter(e => e.type === key).length })),
        // All types' categories; apply() shows those of the selected types.
        categories: Object.entries(MARKET_CATEGORIES).flatMap(([type, list]) => list.map(category => ({
            id: `${type}:${category.key}`,
            plural: category.plural,
            count: entries.filter(e => e.type === type && e.category === category.key).length
        }))).filter(category => category.count),
        folders: folders.map(f => ({ ...f, selected: f.path === state.filters.folder })),
        selectedFolder: selected ?? null,
        columns: [
            { key: "name", label: "Name" },
            { key: "type", label: "Type" },
            { key: null, label: "Stats" },
            { key: "price", label: "Price", numeric: true },
            { key: "rarity", label: "Rarity", numeric: true },
            { key: "hardpoints", label: "HP", numeric: true, tooltip: "Hard points: room for attachments (attachments: how many they take up)" },
            { key: "encumbrance", label: "Enc", numeric: true, tooltip: "Encumbrance (vehicles: cargo capacity)" },
            { key: "folder", label: "Folder" },
            { key: null, label: "" }
        ],
        rows: entries.map(entry => {
            const difficulty = rarityDifficulty(entry.rarity);
            return {
                ...entry,
                typeLabel: MARKET_TYPES[entry.type].label,
                categoryLabel: categoryInfo(entry.type, entry.category)?.label,
                typeIcon: MARKET_TYPES[entry.type].icon,
                hardpointsText: entry.hardpoints === null ? "" : `${usesHardpoints(entry.type) ? "uses " : ""}${entry.hardpoints}`,
                priced: entry.price > 0,
                priceText: entry.price.toLocaleString(),
                rarityTip: `${difficulty.label} to find${difficulty.upgrades ? `, upgraded ${difficulty.upgrades}×` : ""}${entry.restricted ? " · restricted" : ""}`,
                img: entry.img || "icons/svg/item-bag.svg"
            };
        }),
        guide: RARITY_GUIDE,
        total: entries.length
    };
}

/* -------------------------------------------- */
/*  Filtering in place (no re-render)           */
/* -------------------------------------------- */

/** A click on a filter chip: only that value (again: none); with Shift or Ctrl, added or taken out. */
function toggled(values, value, event) {
    if (event.shiftKey || event.ctrlKey || event.metaKey) return values.includes(value) ? values.filter(v => v !== value) : [...values, value];
    return values.length === 1 && values[0] === value ? [] : [value];
}

/** The rows that pass the filters, in the sort order. */
function shownRows(app) {
    return sortEntries(filterEntries(app.marketRows, state.filters), state.sort, state.direction);
}

/** Show the rows that pass the filters, in the sort order, with their count, and mark what is active. */
function apply(app, root) {
    const tbody = root.querySelector("[data-azmk-rows]");
    if (!tbody) return;
    // Open details close (their rows would not follow the sorting).
    for (const details of tbody.querySelectorAll("tr.azmk-details")) details.remove();
    for (const row of tbody.querySelectorAll("tr.azmk-row--open")) row.classList.remove("azmk-row--open");
    const rows = new Map([...tbody.querySelectorAll("tr[data-uuid]")].map(row => [row.dataset.uuid, row]));
    const shown = shownRows(app);
    const keep = new Set(shown.map(e => e.uuid));
    for (const [uuid, row] of rows) row.hidden = !keep.has(uuid);
    const fragment = document.createDocumentFragment();
    for (const entry of shown) {
        const row = rows.get(entry.uuid);
        if (row) fragment.append(row);
    }
    tbody.prepend(fragment);
    const empty = root.querySelector("[data-azmk-empty]");
    if (empty) empty.hidden = shown.length > 0;
    const count = root.querySelector("[data-azmk-count]");
    if (count) count.textContent = shown.length === rows.size ? `${rows.size}` : `${shown.length} of ${rows.size}`;
    for (const th of root.querySelectorAll("[data-azmk-sort]")) {
        const on = th.dataset.azmkSort === state.sort;
        th.classList.toggle("azmk-sorted", on);
        th.classList.toggle("azmk-desc", on && state.direction === "desc");
        th.setAttribute("aria-sort", on ? (state.direction === "desc" ? "descending" : "ascending") : "none");
    }
    const press = (chip, on) => {
        chip.classList.toggle("azmk-chip--on", on);
        chip.setAttribute("aria-pressed", String(on));
    };
    for (const chip of root.querySelectorAll("[data-azmk-type]")) press(chip, state.filters.types.includes(chip.dataset.azmkType));
    const bar = root.querySelector("[data-azmk-categories]");
    for (const chip of bar?.querySelectorAll("[data-azmk-category]") ?? []) {
        chip.hidden = !state.filters.types.includes(chip.dataset.azmkCategory.split(":")[0]);
        press(chip, state.filters.categories.includes(chip.dataset.azmkCategory));
    }
    if (bar) bar.hidden = !bar.querySelector("[data-azmk-category]:not([hidden])");
}

export function bindMarket(app, root) {
    const read = input => {
        const key = input.dataset.azmkFilter;
        if (!key) return;
        state.filters = { ...state.filters, [key]: input.type === "checkbox" ? input.checked : input.value };
        if (key === "folder") {
            app.render({ parts: ["body"] });
            return;
        }
        apply(app, root);
    };
    const bar = root.querySelector(".azmk-browse");
    bar?.addEventListener("input", event => {
        if (event.target.type !== "checkbox" && event.target.tagName !== "SELECT") read(event.target);
    });
    // Text and numbers already updated on input; their change (on blur) would close open details.
    bar?.addEventListener("change", event => {
        if (event.target.type === "checkbox" || event.target.tagName === "SELECT") read(event.target);
    });
    // Rows drag onto sheets (GMs: dragging gives the item, so players browse only).
    if (game.user.isGM) {
        root.querySelector("[data-azmk-rows]")?.addEventListener("dragstart", event => {
            const row = event.target.closest?.("tr[data-uuid]");
            if (!row) return;
            event.dataTransfer.setData("text/plain", JSON.stringify({ type: row.dataset.documentName, uuid: row.dataset.uuid }));
        });
    }
    apply(app, root);
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

export const MARKET_ACTIONS = {
    /** Show or hide a row's details. */
    async marketDetails(event, target) {
        const row = target.closest("tr[data-uuid]");
        if (!row) return;
        const open = row.nextElementSibling?.classList.contains("azmk-details") ? row.nextElementSibling : null;
        if (open) {
            open.remove();
            row.classList.remove("azmk-row--open");
            return;
        }
        const doc = await fromUuid(row.dataset.uuid);
        if (!doc) return;
        const details = document.createElement("tr");
        details.className = "azmk-details";
        const cell = details.insertCell();
        cell.colSpan = row.cells.length;
        await fillDetails(cell, doc);
        row.after(details);
        row.classList.add("azmk-row--open");
    },
    marketSort(event, target) {
        const key = target.closest("[data-azmk-sort]")?.dataset.azmkSort;
        if (!SORT_KEYS.includes(key)) return;
        if (state.sort === key) state.direction = state.direction === "asc" ? "desc" : "asc";
        else {
            state.sort = key;
            state.direction = "asc";
        }
        apply(this, this.element);
    },
    marketType(event, target) {
        const types = toggled(state.filters.types, target.dataset.azmkType, event);
        const categories = state.filters.categories.filter(id => types.includes(id.split(":")[0]));
        state.filters = { ...state.filters, types, categories };
        apply(this, this.element);
    },
    marketCategory(event, target) {
        state.filters = { ...state.filters, categories: toggled(state.filters.categories, target.dataset.azmkCategory, event) };
        apply(this, this.element);
    },
    marketReset() {
        state.filters = defaultFilters();
        this.render({ parts: ["body"] });
    },
    async marketOpen(event, target) {
        const doc = await fromUuid(target.closest("[data-uuid]")?.dataset.uuid);
        if (doc) viewable(doc).sheet?.render(true);
    },
    async marketBuy(event, target) {
        const doc = await fromUuid(target.closest("[data-uuid]")?.dataset.uuid);
        if (doc) await openBuyDialog(doc);
    },
    marketSell() {
        return openSellDialog();
    },
    async marketToggleOpen() {
        if (game.user.isGM) await toggleOpen();
    },
    /** Hide a folder or a single entry from players, or show it again. */
    async marketHide(event, target) {
        if (game.user.isGM) await toggleHidden(target.dataset.hideId);
    },
    async marketExport() {
        if (game.user.isGM) await exportPriceList(shownRows(this).filter(entry => !entry.hidden));
    }
};

/* -------------------------------------------- */
/*  Setup                                       */
/* -------------------------------------------- */

export function initMarket(App) {
    const rerender = foundry.utils.debounce(() => {
        const app = foundry.applications.instances.get(App.DEFAULT_OPTIONS.id);
        if (app?.rendered && app.view === "market") app.render({ parts: ["body"] });
    }, 300);
    initListing(rerender);
    initBuying();
    initSelling();
    for (const name of ["Item", "Actor"]) {
        for (const event of ["create", "update", "delete"]) {
            Hooks.on(`${event}${name}`, doc => {
                if (isMarketDocument(doc)) rerender();
            });
        }
    }
    for (const event of ["createFolder", "updateFolder", "deleteFolder"]) Hooks.on(event, rerender);
}
