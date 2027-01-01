import { cleanImagePath, descriptionHtml } from "../item-maker/item-maker-core.js";

export const NAME_MAX = 120;
export const DESCRIPTION_MAX = 4000;
export const SPECIAL_MAX = 300;
export const CREW_MAX = 200;
export const DURATION_MAX = 40;
export const MAX_WEAPONS = 12;
export const MAX_QUALITIES = 20;

export const DEFAULT_VEHICLE_IMAGE = "systems/starwarsffg/images/defaults/actors/vehicle.png";
export const DEFAULT_WEAPON_IMAGE = "systems/starwarsffg/images/defaults/items/weapon.png";

export const ARCS = ["fore", "aft", "port", "starboard", "dorsal", "ventral"];
export const VEHICLE_RANGES = ["Engaged", "Short", "Medium", "Long", "Extreme", "Strategic"];
export const SENSOR_RANGES = ["None", "Close", "Short", "Medium", "Long", "Extreme"];
export const SIDE_ZONES_SILHOUETTE = 5;
export const WEAPON_SKILL = "Gunnery";

const ID = /^[A-Za-z0-9]{1,32}$/;
const SOURCE = /^(Actor\.[A-Za-z0-9]{1,32}\.)?Item\.[A-Za-z0-9]{1,32}$/;

function int(value, { min = 0, max, fallback = 0 }) {
    const number = Math.trunc(Number(value));
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function text(value, max) {
    return String(value ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);
}

function line(value, max) {
    return text(String(value ?? "").replace(/\s*\n\s*/g, " "), max);
}

function bool(value) {
    return value === true || value === "true" || value === "on";
}

function oneOf(value, list, fallback) {
    return list.includes(value) ? value : fallback;
}

export function emptyWeapon(ranges = VEHICLE_RANGES) {
    return normalizeWeapon({}, ranges);
}

export function normalizeWeapon(raw = {}, ranges = VEHICLE_RANGES) {
    const seen = new Set();
    const qualities = (Array.isArray(raw.qualities) ? raw.qualities : [])
        .filter(q => typeof q?.id === "string" && ID.test(q.id) && !seen.has(q.id) && seen.add(q.id))
        .slice(0, MAX_QUALITIES)
        .map(q => ({ id: q.id, rank: int(q.rank, { min: 1, max: 99, fallback: 1 }) }));
    const arcs = raw.arcs && typeof raw.arcs === "object" ? raw.arcs : { fore: true };
    const fallbackRange = ranges.includes("Short") ? "Short" : ranges[0] ?? "Short";
    return {
        name: text(raw.name, NAME_MAX),
        source: typeof raw.source === "string" && SOURCE.test(raw.source) ? raw.source : "",
        arcs: Object.fromEntries(ARCS.map(arc => [arc, bool(arcs[arc])])),
        skill: line(raw.skill, 60) || WEAPON_SKILL,
        damage: int(raw.damage, { max: 100 }),
        crit: int(raw.crit, { max: 10 }),
        range: oneOf(raw.range, ranges, fallbackRange),
        qualities,
        special: line(raw.special, SPECIAL_MAX)
    };
}

export function emptyVehicleDraft(options) {
    return normalizeVehicleDraft({}, options);
}

export function normalizeVehicleDraft(raw = {}, { ranges = VEHICLE_RANGES } = {}) {
    const has = key => raw[key] !== undefined && raw[key] !== "";
    return {
        name: text(raw.name, NAME_MAX),
        img: cleanImagePath(raw.img) ?? "",
        from: typeof raw.from === "string" && ID.test(raw.from) ? raw.from : "",
        spaceShip: bool(raw.spaceShip),
        silhouette: int(raw.silhouette, { max: 10, fallback: 2 }),
        speed: int(raw.speed, { max: 6, fallback: 1 }),
        handling: int(raw.handling, { min: -6, max: 6 }),
        defenceFore: int(raw.defenceFore, { max: 4 }),
        defenceAft: int(raw.defenceAft, { max: 4 }),
        defencePort: int(raw.defencePort, { max: 4 }),
        defenceStarboard: int(raw.defenceStarboard, { max: 4 }),
        armour: int(raw.armour, { max: 20 }),
        hullTrauma: has("hullTrauma") ? int(raw.hullTrauma, { min: 1, max: 500, fallback: 10 }) : 10,
        systemStrain: has("systemStrain") ? int(raw.systemStrain, { min: 1, max: 500, fallback: 10 }) : 10,
        crew: line(raw.crew, CREW_MAX),
        passengers: int(raw.passengers, { max: 100000 }),
        encumbrance: int(raw.encumbrance, { max: 100000 }),
        hardpoints: int(raw.hardpoints, { max: 50 }),
        sensorRange: oneOf(raw.sensorRange, SENSOR_RANGES, "Short"),
        consumables: int(raw.consumables, { max: 9999 }),
        consumablesDuration: line(raw.consumablesDuration, DURATION_MAX),
        price: int(raw.price, { max: 1e9 }),
        rarity: int(raw.rarity, { max: 20 }),
        restricted: bool(raw.restricted),
        description: text(raw.description, DESCRIPTION_MAX),
        weapons: (Array.isArray(raw.weapons) ? raw.weapons : []).slice(0, MAX_WEAPONS).map(w => normalizeWeapon(w, ranges))
    };
}

export function hasSideZones(silhouette) {
    return silhouette >= SIDE_ZONES_SILHOUETTE;
}

export function validateVehicleDraft(draft) {
    const errors = [];
    if (!draft.name) errors.push("The vehicle needs a name.");
    draft.weapons.forEach((weapon, index) => {
        if (!weapon.name) errors.push(`Weapon ${index + 1} needs a name.`);
        if (!ARCS.some(arc => weapon.arcs[arc])) errors.push(`${weapon.name || `Weapon ${index + 1}`} needs a fire arc.`);
    });
    return errors;
}

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const CREW_LINE = /<p>\s*<strong>\s*Crew:?\s*<\/strong>:?\s*([^<]*)<\/p>/i;

// The system has no text field for the crew, so it goes into the description.
export function biographyHtml(draft) {
    return (draft.crew ? `<p><strong>Crew:</strong> ${escapeHtml(draft.crew)}</p>` : "") + descriptionHtml(draft.description);
}

// `img` and `weaponImages` are used as given: the caller checks them.
export function buildVehicleData(draft, { newId = () => "", folder = null, ownership = undefined, qualityItems = new Map(), img = "", weaponImages = [], flags = {} } = {}) {
    const sides = hasSideZones(draft.silhouette);
    const items = draft.weapons.map((weapon, index) => ({
        name: weapon.name,
        type: "shipweapon",
        img: weaponImages[index] || DEFAULT_WEAPON_IMAGE,
        system: {
            firingarc: { ...weapon.arcs },
            skill: { value: weapon.skill },
            damage: { value: weapon.damage },
            crit: { value: weapon.crit },
            range: { value: weapon.range },
            special: { value: weapon.special },
            // The system's sheet finds a quality by its `_id`, so the copy keeps the property's.
            itemmodifier: weapon.qualities.map(({ id, rank }) => {
                const source = qualityItems.get(id);
                if (!source) return null;
                const copy = structuredClone(source);
                copy.id = newId();
                copy.system = { ...copy.system, rank, rank_current: rank };
                return copy;
            }).filter(Boolean)
        }
    }));

    return {
        name: draft.name,
        type: "vehicle",
        img: img || DEFAULT_VEHICLE_IMAGE,
        system: {
            biography: biographyHtml(draft),
            spaceShip: draft.spaceShip,
            stats: {
                silhouette: { value: draft.silhouette },
                speed: { value: 0, max: draft.speed },
                handling: { value: draft.handling },
                hullTrauma: { value: 0, min: 0, max: draft.hullTrauma },
                systemStrain: { value: 0, min: 0, max: draft.systemStrain },
                shields: { fore: draft.defenceFore, aft: draft.defenceAft, port: sides ? draft.defencePort : 0, starboard: sides ? draft.defenceStarboard : 0 },
                armour: { value: draft.armour },
                sensorRange: { value: draft.sensorRange },
                passengerCapacity: { value: draft.passengers },
                encumbrance: { value: 0, min: 0, max: draft.encumbrance },
                cost: { value: draft.price },
                rarity: { value: draft.rarity, isrestricted: draft.restricted },
                customizationHardPoints: { value: draft.hardpoints },
                consumables: { value: draft.consumables, duration: draft.consumablesDuration }
            }
        },
        // The system's own defaults, which ActorFFG.create skips when the data has a `system`.
        prototypeToken: { actorLink: true, bar1: { attribute: "stats.hullTrauma" }, bar2: { attribute: "stats.systemStrain" } },
        items,
        ...(folder ? { folder } : {}),
        ...(ownership ? { ownership } : {}),
        flags
    };
}

function cleanQualityName(name) {
    return String(name ?? "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
}

export function plainDescription(html) {
    return String(html ?? "")
        .replace(/<\/(p|div|h[1-6]|li)>/gi, "\n\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
        .replace(/[ \t]+/g, " ")
        .replace(/ *\n */g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

export function weaponFromItem(item, { qualities = [], ranges = VEHICLE_RANGES, source = "" } = {}) {
    const byName = new Map(qualities.map(q => [cleanQualityName(q.name), q.id]));
    const missing = [];
    const found = [];
    for (const modifier of Array.isArray(item?.system?.itemmodifier) ? item.system.itemmodifier : []) {
        const id = byName.get(cleanQualityName(modifier?.name));
        if (!id) {
            if (modifier?.name) missing.push(modifier.name);
            continue;
        }
        found.push({ id, rank: modifier.system?.rank ?? 1 });
    }
    const system = item?.system ?? {};
    return {
        weapon: normalizeWeapon({
            name: item?.name,
            source,
            arcs: system.firingarc ?? {},
            skill: system.skill?.value,
            damage: system.damage?.value,
            crit: system.crit?.value,
            range: system.range?.value,
            qualities: found,
            special: system.special?.value
        }, ranges),
        missing
    };
}

export function draftFromVehicle(actor, { qualities = [], ranges = VEHICLE_RANGES, id = "" } = {}) {
    const stats = actor?.system?.stats ?? {};
    const shields = stats.shields ?? {};
    const biography = String(actor?.system?.biography ?? "");
    const crew = biography.match(CREW_LINE)?.[1] ?? "";
    const weapons = (Array.isArray(actor?.items) ? actor.items : [])
        .filter(item => item?.type === "shipweapon")
        .map(item => weaponFromItem(item, { qualities, ranges, source: id && item._id ? `Actor.${id}.Item.${item._id}` : "" }).weapon);
    return normalizeVehicleDraft({
        name: actor?.name,
        from: id,
        img: actor?.img,
        spaceShip: actor?.system?.spaceShip === true,
        silhouette: stats.silhouette?.value,
        speed: stats.speed?.max ?? stats.speed?.value,
        handling: stats.handling?.value,
        defenceFore: shields.fore,
        defenceAft: shields.aft,
        defencePort: shields.port,
        defenceStarboard: shields.starboard,
        armour: stats.armour?.value,
        hullTrauma: stats.hullTrauma?.max,
        systemStrain: stats.systemStrain?.max,
        crew: plainDescription(crew),
        passengers: stats.passengerCapacity?.value,
        encumbrance: stats.encumbrance?.max,
        hardpoints: stats.customizationHardPoints?.value,
        sensorRange: stats.sensorRange?.value,
        consumables: stats.consumables?.value,
        consumablesDuration: stats.consumables?.duration,
        price: stats.cost?.value,
        rarity: stats.rarity?.value,
        restricted: stats.rarity?.isrestricted === true,
        description: plainDescription(biography.replace(CREW_LINE, "")),
        weapons
    }, { ranges });
}

export function silhouettePrices(silhouette, vehicles) {
    const costs = vehicles
        .filter(v => Number(v.silhouette) === silhouette && Number(v.cost) > 0)
        .map(v => Number(v.cost))
        .sort((a, b) => a - b);
    if (!costs.length) return null;
    const middle = Math.floor(costs.length / 2);
    const median = costs.length % 2 ? costs[middle] : Math.round((costs[middle - 1] + costs[middle]) / 2);
    return { count: costs.length, min: costs[0], max: costs[costs.length - 1], median };
}

const credits = n => n.toLocaleString("en-US");

export function priceHintText(silhouette, vehicles) {
    const prices = silhouettePrices(silhouette, vehicles);
    const head = `Vehicles of silhouette ${silhouette} in the world`;
    if (!prices) return `${head}: none with a price.`;
    if (prices.count === 1) return `${head}: 1 costs ${credits(prices.min)}.`;
    const range = prices.min === prices.max ? credits(prices.min) : `${credits(prices.min)}–${credits(prices.max)}`;
    return `${head}: ${prices.count} cost ${range} (median ${credits(prices.median)}).`;
}
