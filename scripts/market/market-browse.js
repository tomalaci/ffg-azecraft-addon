/**
 * Market › Browse: every weapon, armour, gear, attachment, vehicle, vehicle weapon and vehicle
 * attachment in the world, with price, rarity and key stats; sortable and filterable, with a rarity
 * guide. Players buy entries for their character
 * (market-shop.js) and sell what it owns (market-sell.js). GMs can drag rows onto sheets, hide
 * folders and single entries from players, and export the list as a journal.
 *
 * Players see what the GMs have not hidden, and can open its sheet, including documents they have no
 * permission for (Foundry sends every world document to every client).
 */

import { MARKET_CATEGORIES, categoryInfo } from "./market-categories.js";
import { MARKET_TYPES, RARITY_GUIDE, SORT_KEYS, defaultFilters, filterEntries, marketEntry, priceListHtml, qualitiesText, rarityDifficulty, sortEntries, usesHardpoints } from "./market-core.js";
import { BOUGHT_FLAG, OPEN_SETTING, initShop, openBuyDialog, shopOpen } from "./market-shop.js";
import { initSelling, openSellDialog } from "./market-sell.js";

const MODULE_ID = "ffg-azecraft-addon";
/** Ids of the folders, and of the single items and vehicles, hidden from players. */
const HIDDEN_SETTING = "marketHiddenFolders";
/** On an item: the sub-category a GM chose for it. */
const CATEGORY_FLAG = "marketCategory";
/** On an item: a few words for its stats column, such as an armour's special rule. */
const NOTE_FLAG = "marketNote";
const JOURNAL_FLAG = "marketPriceList";

/** Filters and sort order, kept while the window is closed (this client only). */
const state = { filters: defaultFilters(), sort: "price", direction: "asc" };

/** "Parent › Child" for a folder. */
function folderPath(folder) {
    const names = [];
    for (let f = folder; f; f = f.folder) names.unshift(f.name);
    return names.join(" › ");
}

function hiddenIds() {
    const stored = game.settings.get(MODULE_ID, HIDDEN_SETTING);
    return new Set(Array.isArray(stored) ? stored : []);
}

/** Whether a document is hidden itself, or sits in a hidden folder (or below one). */
function inHidden(doc, hidden) {
    if (hidden.has(doc.id)) return true;
    for (let f = doc.folder; f; f = f.folder) if (hidden.has(f.id)) return true;
    return false;
}

/** Whether the Market lists a document at all: a world item or vehicle that nobody has bought. */
function isMarketDocument(doc) {
    return MARKET_TYPES[doc.type]?.doc === doc.documentName && !doc.parent && !doc.pack && !doc.getFlag(MODULE_ID, BOUGHT_FLAG);
}

function isForSale(doc, user) {
    return isMarketDocument(doc) && (user.isGM || !inHidden(doc, hiddenIds()));
}

function marketDocuments() {
    return [...game.items, ...game.actors].filter(isMarketDocument);
}

/** The rows this user sees. */
export function marketEntries() {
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

/** Folders that hold something the Market lists, as {id, path, hidden}, sorted by path. */
function marketFolders(entriesByFolder) {
    const hidden = hiddenIds();
    const seen = new Map();
    for (const doc of marketDocuments()) {
        for (let f = doc.folder; f; f = f.folder) {
            if (!game.user.isGM && inHidden(doc, hidden)) break;
            const path = folderPath(f);
            if (!seen.has(path)) seen.set(path, { id: f.id, path, hidden: hidden.has(f.id), count: entriesByFolder.get(path) ?? 0 });
        }
    }
    return [...seen.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export function marketContext() {
    const entries = sortEntries(marketEntries(), state.sort, state.direction);
    const byFolder = new Map();
    for (const entry of entries) byFolder.set(entry.folder, (byFolder.get(entry.folder) ?? 0) + 1);
    const folders = marketFolders(byFolder);
    const selected = folders.find(f => f.path === state.filters.folder);
    const types = new Set(state.filters.types);
    return {
        isGM: game.user.isGM,
        open: shopOpen(),
        canBuy: shopOpen() || game.user.isGM,
        filters: state.filters,
        sort: state.sort,
        direction: state.direction,
        types: Object.entries(MARKET_TYPES).map(([key, t]) => ({ key, ...t, active: types.has(key), count: entries.filter(e => e.type === key).length })),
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
        ].map(c => ({ ...c, sorted: c.key === state.sort, desc: c.key === state.sort && state.direction === "desc" })),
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

/** Show the rows that pass the filters, in the sort order, and update the count. */
function apply(app, root) {
    const tbody = root.querySelector("[data-azmk-rows]");
    if (!tbody) return;
    // Open details close (their rows would not follow the sorting).
    for (const details of tbody.querySelectorAll("tr.azmk-details")) details.remove();
    for (const row of tbody.querySelectorAll("tr.azmk-row--open")) row.classList.remove("azmk-row--open");
    const rows = new Map([...tbody.querySelectorAll("tr[data-uuid]")].map(row => [row.dataset.uuid, row]));
    const entries = app.marketRows ?? [];
    const shown = sortEntries(filterEntries(entries, state.filters), state.sort, state.direction);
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
    if (count) count.textContent = shown.length === entries.length ? `${entries.length}` : `${shown.length} of ${entries.length}`;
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
    // Rows for filtering, from the same data the template rendered.
    app.marketRows = marketEntries();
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

async function exportJournal(app) {
    if (!game.user.isGM) return;
    const rows = sortEntries(filterEntries(app.marketRows ?? marketEntries(), state.filters), state.sort, state.direction)
        .filter(entry => !entry.hidden);
    if (!rows.length) {
        ui.notifications.warn("Nothing to export: no rows pass the filters.");
        return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const html = priceListHtml(rows, { note: `From the Market on ${date}: ${rows.length} entries, as filtered and sorted there. Export again to refresh.` });
    let journal = game.journal.find(j => j.getFlag(MODULE_ID, JOURNAL_FLAG));
    if (journal) {
        const page = journal.pages.contents[0];
        if (page) await page.update({ "text.content": html });
        else await journal.createEmbeddedDocuments("JournalEntryPage", [{ name: "Price list", type: "text", text: { content: html } }]);
    } else {
        journal = await JournalEntry.implementation.create({
            name: "Price list",
            ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
            flags: { [MODULE_ID]: { [JOURNAL_FLAG]: true } },
            pages: [{ name: "Price list", type: "text", text: { content: html } }]
        });
    }
    ui.notifications.info(`Price list exported (${rows.length} entries).`);
    journal?.sheet?.render(true);
}

/** The details under a row: description, qualities, special, and a vehicle's weapons. */
async function detailsHtml(doc) {
    const escape = foundry.utils.escapeHTML;
    const system = doc.system ?? {};
    const parts = [];
    const vehicle = doc.documentName === "Actor";
    const qualities = qualitiesText(system.itemmodifier);
    if (qualities) parts.push(`<p><strong>Qualities:</strong> ${escape(qualities)}</p>`);
    const special = system.special?.value;
    if (special) parts.push(`<p><strong>Special:</strong> ${escape(String(special))}</p>`);
    if (vehicle) {
        const stats = system.stats ?? {};
        const defence = ["fore", "port", "starboard", "aft"].map(side => `${side} ${Number(stats.shields?.[side]) || 0}`).join(", ");
        parts.push(`<p><strong>Defence:</strong> ${escape(defence)} · <strong>Crew:</strong> ${escape(Object.values(stats.crew ?? {}).map(c => c?.role ?? c).filter(v => typeof v === "string").join(", ") || "–")} · <strong>Passengers:</strong> ${Number(stats.passengerCapacity?.value) || 0}</p>`);
        const weapons = doc.items.filter(item => item.type === "shipweapon").map(item => {
            const q = qualitiesText(item.system.itemmodifier);
            return `<li>${escape(item.name)} (Dam ${Number(item.system.damage?.value) || 0}, Crit ${Number(item.system.crit?.value) || "–"}, ${escape(item.system.range?.value ?? "")}${q ? `; ${escape(q)}` : ""})</li>`;
        });
        if (weapons.length) parts.push(`<p><strong>Weapons:</strong></p><ul>${weapons.join("")}</ul>`);
    }
    const description = vehicle ? system.biography : system.description;
    if (description) {
        const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(String(description), { secrets: doc.isOwner, relativeTo: doc });
        parts.push(`<div class="azmk-description">${html}</div>`);
    }
    return parts.join("") || '<p class="azim-muted">No description.</p>';
}

/** For GMs: a list to put an item in another sub-category than the one worked out for it. */
function categoryPicker(doc) {
    const categories = MARKET_CATEGORIES[doc.type];
    if (!game.user.isGM || !categories) return "";
    const chosen = doc.getFlag(MODULE_ID, CATEGORY_FLAG) ?? "";
    const options = [{ key: "", plural: "Automatic" }, ...categories]
        .map(c => `<option value="${c.key}" ${c.key === chosen ? "selected" : ""}>${c.plural}</option>`).join("");
    return `<label class="azmk-set-category">Category <select data-azmk-set-category>${options}</select></label>`;
}

/** (A nested update: the system's items drop dotted flag keys.) */
function setCategory(doc, key) {
    return doc.update({ flags: { [MODULE_ID]: key ? { [CATEGORY_FLAG]: key } : { [`-=${CATEGORY_FLAG}`]: null } } });
}

/**
 * The document, or for a user who does not own it a read-only copy they may view: everything the
 * Market lists can be opened, without changing the permissions of the world's documents.
 */
function viewable(doc) {
    if (doc.isOwner) return doc;
    const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const copy = doc.clone({
        ownership: { default: OBSERVER, [game.user.id]: OBSERVER },
        flags: { starwarsffg: { config: doc.flags.starwarsffg?.config ?? {} } }
    }, { keepId: true });
    // The system's sheets save flags when they open, which fails for anyone but an owner.
    copy.update = async () => copy;
    return copy;
}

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
        details.innerHTML = `<td colspan="9">${await detailsHtml(doc)}${categoryPicker(doc)}</td>`;
        details.querySelector("[data-azmk-set-category]")?.addEventListener("change", event => setCategory(doc, event.target.value));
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
        if (doc) await openBuyDialog(doc, isForSale);
    },
    marketSell() {
        return openSellDialog();
    },
    async marketToggleOpen() {
        if (game.user.isGM) await game.settings.set(MODULE_ID, OPEN_SETTING, !shopOpen());
    },
    /** Hide a folder or a single entry from players, or show it again. */
    async marketHide(event, target) {
        if (!game.user.isGM) return;
        const id = target.dataset.hideId;
        const hidden = hiddenIds();
        if (hidden.has(id)) hidden.delete(id);
        else hidden.add(id);
        await game.settings.set(MODULE_ID, HIDDEN_SETTING, [...hidden]);
    },
    marketExport() {
        return exportJournal(this);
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
    game.settings.register(MODULE_ID, HIDDEN_SETTING, {
        name: "Market: folders and entries hidden from players",
        scope: "world",
        config: false,
        type: Array,
        default: [],
        onChange: rerender
    });
    initShop({ isForSale, onChange: rerender });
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
