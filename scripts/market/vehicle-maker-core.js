/**
 * Vehicle Maker rules (pure, unit-tested): the vehicle form's draft, turning it into starwarsffg
 * vehicle Actor data with embedded ship weapons, prefilling it from an existing vehicle or ship
 * weapon, and the price hint from the world's vehicles of the same silhouette.
 *
 * Players' vehicles are created by the active GM's client from a draft (plain values only), so the
 * draft is normalized here and the Actor data is always built by this code, never taken from a client.
 */

import { cleanImagePath, descriptionHtml } from "../item-maker/item-maker-core.js";

export const NAME_MAX = 120;
export const DESCRIPTION_MAX = 4000;
export const SPECIAL_MAX = 300;
export const CREW_MAX = 200;
export const DURATION_MAX = 40;
export const MAX_WEAPONS = 12;
export const MAX_QUALITIES = 20;

/** The system's default vehicle image (actor-ffg.js _preCreate); ship weapons get its weapon image (it has none of their own). */
export const DEFAULT_VEHICLE_IMAGE = "systems/starwarsffg/images/defaults/actors/vehicle.png";
export const DEFAULT_WEAPON_IMAGE = "systems/starwarsffg/images/defaults/items/weapon.png";

export const ARCS = ["fore", "aft", "port", "starboard", "dorsal", "ventral"];
/** Vehicle weapon ranges of the system's Genesys range bands (CONFIG.FFG.vehicle_ranges); the window passes the world's. */
export const VEHICLE_RANGES = ["Engaged", "Short", "Medium", "Long", "Extreme", "Strategic"];
/** CONFIG.FFG.sensor_ranges */
export const SENSOR_RANGES = ["None", "Close", "Short", "Medium", "Long", "Extreme"];
/** Genesys: vehicles of silhouette 5 and up also have port and starboard defence zones. */
export const SIDE_ZONES_SILHOUETTE = 5;
/** The skill new ship weapons roll (copied weapons keep theirs). */
export const WEAPON_SKILL = "Gunnery";

const ID = /^[A-Za-z0-9]{1,32}$/;
/** A world ship weapon or one on a world actor: "Item.<id>" or "Actor.<id>.Item.<id>". */
const SOURCE = /^(Actor\.[A-Za-z0-9]{1,32}\.)?Item\.[A-Za-z0-9]{1,32}$/;

function int(value, { min = 0, max, fallback = 0 }) {
    const number = Math.trunc(Number(value));
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function text(value, max) {
    return String(value ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);
}

/** A one-line text (crew, a weapon's special): no line breaks. */
function line(value, max) {
    return text(String(value ?? "").replace(/\s*\n\s*/g, " "), max);
}

function bool(value) {
    return value === true || value === "true" || value === "on";
}

function oneOf(value, list, fallback) {
    return list.includes(value) ? value : fallback;
}

/* -------------------------------------------- */
/*  Drafts                                      */
/* -------------------------------------------- */

/** A blank weapon row. */
export function emptyWeapon(ranges = VEHICLE_RANGES) {
    return normalizeWeapon({}, ranges);
}

/** One weapon row, cleaned and clamped. */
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
        // Where the row was copied from (its image is used); checked again on the GM's client.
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

/** A blank vehicle. */
export function emptyVehicleDraft(options) {
    return normalizeVehicleDraft({}, options);
}

/**
 * The form's values, cleaned and clamped. Unknown fields are dropped; every field has a value.
 * @param {object} raw
 * @param {object} [options]
 * @param {string[]} [options.ranges]  the world's vehicle weapon ranges
 */
export function normalizeVehicleDraft(raw = {}, { ranges = VEHICLE_RANGES } = {}) {
    const has = key => raw[key] !== undefined && raw[key] !== "";
    return {
        name: text(raw.name, NAME_MAX),
        img: cleanImagePath(raw.img) ?? "",
        // The world vehicle it started from (its image may be kept); checked on the GM's client.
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

/** Whether a vehicle of this silhouette has port and starboard defence. */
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

/* -------------------------------------------- */
/*  Actor data                                  */
/* -------------------------------------------- */

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const CREW_LINE = /<p>\s*<strong>\s*Crew:?\s*<\/strong>:?\s*([^<]*)<\/p>/i;

/** The vehicle's description: the crew line (the system has no crew text field), then the text. */
export function biographyHtml(draft) {
    return (draft.crew ? `<p><strong>Crew:</strong> ${escapeHtml(draft.crew)}</p>` : "") + descriptionHtml(draft.description);
}

/**
 * Actor data for `Actor.create` from a normalized draft.
 * @param {object} draft  normalizeVehicleDraft output
 * @param {object} options
 * @param {() => string} [options.newId]                  id for each quality copy
 * @param {string|null} [options.folder]
 * @param {object} [options.ownership]
 * @param {Map<string, object>} [options.qualityItems]   property items by id, as plain data (toObject)
 * @param {string} [options.img]                          the vehicle's image (checked by the caller)
 * @param {string[]} [options.weaponImages]               each weapon's image, by row (checked by the caller)
 * @param {object} [options.flags]
 */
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
            // Like dropping a quality on the weapon (as the Item Maker does): the copy keeps the
            // property's _id and gets its own id.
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
        // The system's own token defaults for new vehicles (ActorFFG.create skips them when data has a system).
        prototypeToken: { actorLink: true, bar1: { attribute: "stats.hullTrauma" }, bar2: { attribute: "stats.systemStrain" } },
        items,
        ...(folder ? { folder } : {}),
        ...(ownership ? { ownership } : {}),
        flags
    };
}

/* -------------------------------------------- */
/*  Prefill from world documents                */
/* -------------------------------------------- */

function cleanQualityName(name) {
    return String(name ?? "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
}

/** Plain text of a description (paragraphs become empty lines). */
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

/**
 * A weapon row from a ship weapon's plain data; its qualities are matched by name to `qualities`
 * ({id, name}: the world's properties). `missing` lists the quality names not found.
 */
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

/**
 * A draft from a vehicle Actor's plain data (toObject), with its ship weapons.
 * @param {object} actor
 * @param {object} [options]
 * @param {{id: string, name: string}[]} [options.qualities]  the world's properties, to match weapon qualities by name
 * @param {string[]} [options.ranges]
 * @param {string} [options.id]  the vehicle's id (kept as `from`)
 */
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

/* -------------------------------------------- */
/*  Price hint                                  */
/* -------------------------------------------- */

/**
 * The prices of priced vehicles of a silhouette: {count, min, max, median}, or null when there are
 * none. `vehicles` are {silhouette, cost}.
 */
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

/** The price hint under the price field. */
export function priceHintText(silhouette, vehicles) {
    const prices = silhouettePrices(silhouette, vehicles);
    const head = `Vehicles of silhouette ${silhouette} in the world`;
    if (!prices) return `${head}: none with a price.`;
    if (prices.count === 1) return `${head}: 1 costs ${credits(prices.min)}.`;
    const range = prices.min === prices.max ? credits(prices.min) : `${credits(prices.min)}–${credits(prices.max)}`;
    return `${head}: ${prices.count} cost ${range} (median ${credits(prices.median)}).`;
}
