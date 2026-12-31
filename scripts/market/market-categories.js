/**
 * Market sub-categories (pure, unit-tested): what kind of weapon, armour or attachment an entry is.
 * A GM's choice (the item flag `marketCategory`) wins; otherwise it is worked out from the item's
 * name, folder and stats.
 */

export const MARKET_CATEGORIES = Object.freeze({
    weapon: [
        { key: "pistol", label: "Pistol", plural: "Pistols" },
        { key: "smg", label: "Submachine gun", plural: "Submachine guns" },
        { key: "shotgun", label: "Shotgun", plural: "Shotguns" },
        { key: "rifle", label: "Assault rifle", plural: "Assault rifles" },
        { key: "sniper", label: "Sniper rifle", plural: "Sniper rifles" },
        { key: "heavy", label: "Heavy weapon", plural: "Heavy weapons" },
        { key: "explosive", label: "Explosive", plural: "Grenades and explosives" },
        { key: "melee", label: "Melee", plural: "Melee" },
        { key: "omni", label: "Omni-tool", plural: "Omni-tools and blades" },
        { key: "amp", label: "Biotic amp", plural: "Biotic amps" },
        { key: "other", label: "", plural: "Other" }
    ],
    armour: [
        { key: "light", label: "Light", plural: "Light armour" },
        { key: "medium", label: "Medium", plural: "Medium armour" },
        { key: "heavy", label: "Heavy", plural: "Heavy armour" },
        { key: "helmet", label: "Helmet", plural: "Helmets and visors" },
        { key: "clothing", label: "Clothing", plural: "Clothing and suits" }
    ],
    itemattachment: [
        { key: "weapon", label: "For weapons", plural: "For weapons" },
        { key: "armour", label: "For armour", plural: "For armour" },
        { key: "omni", label: "For omni-tools", plural: "For omni-tools" },
        { key: "other", label: "", plural: "Other" }
    ]
});

/** Names that say what a weapon is; the first match counts (a submachine gun is not a machine gun). */
const WEAPON_NAMES = [
    ["explosive", /\b(grenade|charge|mine|explosives?)\b(?! launcher)/],
    ["smg", /\b(submachine|smg|machine pistol)\b/],
    ["heavy", /\b(launcher|flame ?thrower|cannon|projector|machine gun|minigun)\b/],
    ["shotgun", /\bshotgun\b/],
    ["sniper", /\b(sniper|marksman|anti-?materiel|harpoon)\b/],
    ["pistol", /\b(pistol|revolver|handgun)\b/],
    ["rifle", /\b(rifle|carbine)\b/]
];

function weaponCategory(name, folder, system) {
    const skill = String(system.skill?.value ?? "").toLowerCase();
    if (skill === "biotics") return "amp";
    if (skill === "tech" || /omni-?(tool|blade|bow|shield|gauntlet)/.test(`${name} ${folder}`)) return "omni";
    if (skill === "melee" || skill === "brawl") return "melee";
    const named = WEAPON_NAMES.find(([, pattern]) => pattern.test(name));
    if (named) return named[0];
    if (skill === "gunnery") return "heavy";
    if (skill === "mechanics") return "explosive";
    if (/light/.test(skill)) return "pistol";
    if (/heavy/.test(skill)) return system.range?.value === "Extreme" ? "sniper" : "rifle";
    return "other";
}

function armourCategory(name, system) {
    if (/\b(helmet|visor|hood|mask|goggles)\b/.test(name)) return "helmet";
    const weight = /\b(light|medium|heavy)\b/.exec(name)?.[1];
    if (weight) return weight;
    const soak = Number(system.soak?.value) || 0;
    const defence = Number(system.defence?.value) || 0;
    // Without defence it has no kinetic barriers: clothes, or a plain environment suit.
    if (!defence) return "clothing";
    return soak + defence >= 4 ? "heavy" : soak + defence === 3 ? "medium" : "light";
}

/** What an attachment fits; many say "all", and then its folder tells. */
function attachmentCategory(folder, system) {
    if (["weapon", "armour"].includes(system.type)) return system.type;
    if (/omni-?tool/.test(folder)) return "omni";
    if (/armou?r/.test(folder)) return "armour";
    return /weapon/.test(folder) ? "weapon" : "other";
}

/** The category key of an entry, or "" for a type without categories. `chosen` is the GM's own choice, if any. */
export function categoryOf({ type, name, folder = "", system = {}, chosen = "" }) {
    const categories = MARKET_CATEGORIES[type];
    if (!categories) return "";
    if (categories.some(category => category.key === chosen)) return chosen;
    const lowerName = String(name ?? "").toLowerCase();
    const lowerFolder = String(folder ?? "").toLowerCase();
    if (type === "weapon") return weaponCategory(lowerName, lowerFolder, system);
    if (type === "armour") return armourCategory(lowerName, system);
    return attachmentCategory(lowerFolder, system);
}

export function categoryInfo(type, key) {
    return MARKET_CATEGORIES[type]?.find(category => category.key === key) ?? null;
}

/** Position within its type, for sorting. */
export function categoryOrder(type, key) {
    return MARKET_CATEGORIES[type]?.findIndex(category => category.key === key) ?? -1;
}
