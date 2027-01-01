/** A trimmed port of the Health Estimate module's starwarsffg provider and estimate logic (MIT, see LICENSE in this folder). */

export const MODULE_ID = "ffg-azecraft-addon";
export const LEGACY_ID = "healthEstimate";

export const ORGANIC_TYPES = Object.freeze(["character", "minion", "rival", "nemesis"]);
export const VEHICLE_TYPES = Object.freeze(["vehicle"]);

export const STATES = Object.freeze([
    { value: 0, label: "Unconscious" },
    { value: 25, label: "Near Death" },
    { value: 50, label: "Badly Injured" },
    { value: 75, label: "Injured" },
    { value: 99, label: "Barely Injured" },
    { value: 100, label: "Unharmed" }
]);
export const VEHICLE_STATES = Object.freeze([
    { value: 0, label: "Wrecked" },
    { value: 20, label: "Flaming" },
    { value: 40, label: "Smoking" },
    { value: 60, label: "Battered" },
    { value: 80, label: "Scratched" },
    { value: 100, label: "Pristine" }
]);
export const DEAD_LABEL = "Dead";
export const DEAD_COLORS = Object.freeze({ fill: "#990000", stroke: "#340000" });

export const VISIBILITY = Object.freeze({
    all: "Everyone, every token",
    playersNpcs: "Players see NPCs only, GMs see every token",
    npcs: "Everyone, NPCs only",
    gm: "GMs only"
});

const AT_THRESHOLD_FRACTION = 0.001;

export function trackFraction(track) {
    const value = Number(track?.value);
    const max = Number(track?.max);
    if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return null;
    // Genesys: wounds count up, and a target is out only when they exceed the threshold, not at it.
    if (value > max) return 0;
    if (value === max) return AT_THRESHOLD_FRACTION;
    return Math.min(1, Math.max(0, (max - value) / max));
}

export function actorHealth(actor, { hideVehicles = false } = {}) {
    const type = actor?.type;
    if (VEHICLE_TYPES.includes(type)) {
        if (hideVehicles) return null;
        const fraction = trackFraction(actor.system?.stats?.hullTrauma);
        return fraction === null ? null : { fraction, vehicle: true };
    }
    if (!ORGANIC_TYPES.includes(type)) return null;
    const fraction = trackFraction(actor.system?.stats?.wounds);
    return fraction === null ? null : { fraction, vehicle: false };
}

export function bracket(fraction, states = STATES) {
    let percent = fraction * 100;
    percent = percent !== 0 && Math.floor(percent) === 0 ? 0.1 : Math.trunc(percent);
    const index = states.findIndex(state => state.value >= percent);
    return index < 0 ? { label: "", index } : { label: states[index].label, index };
}

export function hslToHex(h, s, l) {
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const channel = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return `#${[channel(0), channel(8), channel(4)].map(c => c.toString(16).padStart(2, "0")).join("")}`;
}

export function estimateColors(fraction) {
    const hue = 120 * Math.min(1, Math.max(0, fraction));
    return { fill: hslToHex(hue, 1, 0.5), stroke: hslToHex(hue, 1, 0.18) };
}

function flag(flags, key, legacyKey = key) {
    const own = flags?.[MODULE_ID]?.[key];
    if (typeof own === "boolean") return own;
    return Boolean(flags?.[LEGACY_ID]?.[legacyKey]);
}

export const FLAGS = Object.freeze({
    hidden: { key: "healthEstimateHidden", legacy: "hideHealthEstimate" },
    dead: { key: "healthEstimateDead", legacy: "dead" },
    dontMarkDead: { key: "healthEstimateDontMarkDead", legacy: "dontMarkDead" }
});
export const AUTO_DEAD_FLAG = "healthEstimateAutoDead";

export function readFlags(tokenFlags, actorFlags) {
    const read = ({ key, legacy }) => flag(tokenFlags, key, legacy) || flag(actorFlags, key, legacy);
    return { hidden: read(FLAGS.hidden), dead: read(FLAGS.dead), dontMarkDead: read(FLAGS.dontMarkDead) };
}

export function visibleTo(mode, { isGM, npc }) {
    switch (mode) {
        case "gm": return isGM;
        case "npcs": return npc;
        case "playersNpcs": return isGM || npc;
        default: return true;
    }
}

export function diesAtZero({ type, playerOwned, fraction, npcsDie, dontMarkDead }) {
    return Boolean(npcsDie) && ORGANIC_TYPES.includes(type) && !playerOwned && fraction === 0 && !dontMarkDead;
}

export function estimate({ actor, playerOwned, flags, statusDead = false, npcsDie = true, hideVehicles = false, isGM = false }) {
    const health = actorHealth(actor, { hideVehicles });
    if (!health) return null;
    const organic = !health.vehicle;
    const dead = organic && (flags.dead || statusDead || diesAtZero({
        type: actor.type, playerOwned, fraction: health.fraction, npcsDie, dontMarkDead: flags.dontMarkDead
    }));
    const label = dead ? DEAD_LABEL : bracket(health.fraction, health.vehicle ? VEHICLE_STATES : STATES).label;
    const colors = dead ? DEAD_COLORS : estimateColors(health.fraction);
    return { label: flags.hidden && isGM ? `${label}*` : label, ...colors, dead };
}
