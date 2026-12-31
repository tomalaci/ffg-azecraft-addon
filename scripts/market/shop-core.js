/**
 * Buying and selling in the Market: pure rules (unit-tested). What an entry can be bought for, where it
 * goes (the character, an item with free hard points, or a vehicle), what it costs and what a sale brings.
 */

export const MAX_QUANTITY = 99;

/** Where a bought entry goes: into the character's items, fitted onto one of them, onto a vehicle, or as a vehicle of its own. */
const DELIVERY = Object.freeze({ itemattachment: "item", shipweapon: "vehicle", shipattachment: "vehicle", vehicle: "actor" });

export function deliveryOf(type) {
    return DELIVERY[type] ?? "character";
}

/** Several at once only for things a character simply carries. */
export function allowsQuantity(type) {
    return deliveryOf(type) === "character";
}

export function cleanQuantity(type, raw) {
    if (!allowsQuantity(type)) return 1;
    const n = Math.trunc(Number(raw));
    return Number.isFinite(n) ? Math.min(MAX_QUANTITY, Math.max(1, n)) : 1;
}

/** Credits as a number (the sheet can leave them as text such as "1,250"). */
export function creditsOf(value) {
    if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
    return parseInt(String(value ?? "").replace(/[^0-9-]/g, ""), 10) || 0;
}

const hardpoints = system => Number(system?.hardpoints?.value) || 0;

/** Hard points left on a weapon, armour or vehicle weapon after the attachments on it. */
export function freeHardpoints(system = {}) {
    const total = Number(system.hardpoints?.adjusted ?? system.hardpoints?.value) || 0;
    return total - (system.itemattachment ?? []).reduce((sum, attachment) => sum + hardpoints(attachment?.system), 0);
}

/** Whether an attachment goes on an item of this type (the system's own rule for dropping one there). */
export function attachmentFits(attachmentSystem, targetType) {
    const kind = attachmentSystem?.type;
    if (!["weapon", "armour", "shipweapon"].includes(targetType)) return false;
    return kind === "all" || kind === targetType || (kind === "weapon" && targetType === "shipweapon");
}

/** Items (plain { id, name, type, system }) an attachment can be fitted onto now, most free hard points first. */
export function attachmentTargets(attachmentSystem, items) {
    const needed = hardpoints(attachmentSystem);
    return items
        .filter(item => attachmentFits(attachmentSystem, item.type))
        .map(item => ({ id: item.id, name: item.name, free: freeHardpoints(item.system) }))
        .filter(target => target.free >= needed)
        .sort((a, b) => b.free - a.free || a.name.localeCompare(b.name));
}

/** Hard points left on a vehicle (source data) after its vehicle attachments. */
export function freeVehicleHardpoints(system, items) {
    const total = Number(system?.stats?.customizationHardPoints?.value) || 0;
    return total - items.filter(item => item.type === "shipattachment").reduce((sum, item) => sum + hardpoints(item.system), 0);
}

/** Why a purchase cannot go through, or "" when it can. */
export function purchaseProblem({ price, quantity, credits, open = true, isGM = false, free = false }) {
    if (!open && !isGM) return "The Market is closed for buying right now.";
    if (free && isGM) return "";
    if (!(price > 0)) return "This has no price yet; ask the GM.";
    const total = price * quantity;
    if (credits < total) return `Not enough credits: ${total.toLocaleString("en-US")} needed, ${credits.toLocaleString("en-US")} available.`;
    return "";
}

/** How many of an item there are to sell: one unless its sheet says otherwise (0: used up). */
export function ownedQuantity(system) {
    const raw = system?.quantity?.value;
    if (raw === undefined || raw === null || raw === "") return 1;
    return Math.max(0, Math.trunc(Number(raw)) || 0);
}

/** The share of the price a seller gets, 0 to 1 in whole percents; the full price unless given. */
export function cleanShare(raw) {
    const share = Number(raw ?? 1);
    return Number.isFinite(share) ? Math.round(Math.min(1, Math.max(0, share)) * 100) / 100 : 1;
}

/**
 * What a sale brings: `price` for each, plus `extras` (the parts bought for it, which go with the last
 * one), times the share.
 */
export function saleTotal({ price, extras = 0, owned, quantity, share }) {
    return Math.round((price * quantity + (quantity >= owned ? extras : 0)) * share);
}
