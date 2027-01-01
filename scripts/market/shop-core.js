export const MAX_QUANTITY = 99;

const DELIVERY = Object.freeze({ itemattachment: "item", shipweapon: "vehicle", shipattachment: "vehicle", vehicle: "actor" });

export function deliveryOf(type) {
    return DELIVERY[type] ?? "character";
}

export function allowsQuantity(type) {
    return deliveryOf(type) === "character";
}

export function cleanQuantity(type, raw) {
    if (!allowsQuantity(type)) return 1;
    const n = Math.trunc(Number(raw));
    return Number.isFinite(n) ? Math.min(MAX_QUANTITY, Math.max(1, n)) : 1;
}

// The system's sheet can store credits as text such as "1,250".
export function creditsOf(value) {
    if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
    return parseInt(String(value ?? "").replace(/[^0-9-]/g, ""), 10) || 0;
}

const hardpoints = system => Number(system?.hardpoints?.value) || 0;

export function freeHardpoints(system = {}) {
    const total = Number(system.hardpoints?.adjusted ?? system.hardpoints?.value) || 0;
    return total - (system.itemattachment ?? []).reduce((sum, attachment) => sum + hardpoints(attachment?.system), 0);
}

// The system's own rule (item-sheet-ffg.js _onDropItem).
export function attachmentFits(attachmentSystem, targetType) {
    const kind = attachmentSystem?.type;
    if (!["weapon", "armour", "shipweapon"].includes(targetType)) return false;
    return kind === "all" || kind === targetType || (kind === "weapon" && targetType === "shipweapon");
}

export function attachmentTargets(attachmentSystem, items) {
    const needed = hardpoints(attachmentSystem);
    return items
        .filter(item => attachmentFits(attachmentSystem, item.type))
        .map(item => ({ id: item.id, name: item.name, free: freeHardpoints(item.system) }))
        .filter(target => target.free >= needed)
        .sort((a, b) => b.free - a.free || a.name.localeCompare(b.name));
}

export function freeVehicleHardpoints(system, items) {
    const total = Number(system?.stats?.customizationHardPoints?.value) || 0;
    return total - items.filter(item => item.type === "shipattachment").reduce((sum, item) => sum + hardpoints(item.system), 0);
}

export function purchaseProblem({ price, quantity, credits, open = true, isGM = false, free = false }) {
    if (!open && !isGM) return "The Market is closed for buying right now.";
    if (free && isGM) return "";
    if (!(price > 0)) return "This has no price yet; ask the GM.";
    const total = price * quantity;
    if (credits < total) return `Not enough credits: ${total.toLocaleString("en-US")} needed, ${credits.toLocaleString("en-US")} available.`;
    return "";
}

export function ownedQuantity(system) {
    const raw = system?.quantity?.value;
    if (raw === undefined || raw === null || raw === "") return 1;
    return Math.max(0, Math.trunc(Number(raw)) || 0);
}

export function cleanShare(raw) {
    const share = Number(raw ?? 1);
    return Number.isFinite(share) ? Math.round(Math.min(1, Math.max(0, share)) * 100) / 100 : 1;
}

export function saleTotal({ price, extras = 0, owned, quantity, share }) {
    return Math.round((price * quantity + (quantity >= owned ? extras : 0)) * share);
}
