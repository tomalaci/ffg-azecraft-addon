/**
 * Market › one entry: the details under its row, a GM's choice of category, and its full sheet.
 */

import { MARKET_CATEGORIES } from "./market-categories.js";
import { qualitiesText } from "./market-core.js";

const MODULE_ID = "ffg-azecraft-addon";
/** On an item: the sub-category a GM chose for it. */
export const CATEGORY_FLAG = "marketCategory";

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

/** Fill a table cell with an entry's details and, for GMs, its category list. */
export async function fillDetails(cell, doc) {
    cell.innerHTML = `${await detailsHtml(doc)}${categoryPicker(doc)}`;
    cell.querySelector("[data-azmk-set-category]")?.addEventListener("change", event => setCategory(doc, event.target.value));
}

/**
 * The document, or for a user who does not own it a read-only copy they may view: everything the
 * Market lists can be opened, without changing the permissions of the world's documents.
 */
export function viewable(doc) {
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
