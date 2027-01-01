export const MODULE_ID = "ffg-azecraft-addon";

export const ART_TYPES = ["minion", "rival", "nemesis", "minion-synthetic", "rival-synthetic", "nemesis-synthetic", "character", "vehicle"];

export const TYPE_LABELS = {
    minion: "Minion",
    rival: "Rival",
    nemesis: "Nemesis",
    "minion-synthetic": "Minion (mech, drone, robot)",
    "rival-synthetic": "Rival (mech, drone, robot)",
    "nemesis-synthetic": "Nemesis (mech, drone, robot)",
    character: "Character",
    vehicle: "Vehicle"
};

const NPC_TYPES = new Set(["minion", "rival", "nemesis"]);
const SYNTHETIC_ABILITY = /\b(Mechanical|Synthetic)\s*(<\/[a-z]+>\s*)?:/i;

export function isSynthetic(biography, flag = undefined) {
    if (typeof flag === "boolean") return flag;
    return SYNTHETIC_ABILITY.test(String(biography ?? ""));
}

export function artKind(type, synthetic = false) {
    return synthetic && NPC_TYPES.has(type) ? `${type}-synthetic` : type;
}

function baseType(kind) {
    return String(kind ?? "").replace(/-synthetic$/, "");
}

export const MYSTERY_MAN = "icons/svg/mystery-man.svg";

export function systemDefaultArt(type) {
    return `systems/starwarsffg/images/defaults/actors/${type}.png`;
}

export function addonDefaultArt(type) {
    return `modules/${MODULE_ID}/assets/default-art/${type}.svg`;
}

export function defaultArtConfig() {
    return Object.fromEntries(ART_TYPES.map(type => [type, { art: addonDefaultArt(type), token: "" }]));
}

function cleanPath(value) {
    return typeof value === "string" ? value.trim() : "";
}

export function normalizeArtConfig(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    return Object.fromEntries(ART_TYPES.map(type => {
        const entry = source[type] && typeof source[type] === "object" ? source[type] : {};
        return [type, { art: cleanPath(entry.art) || addonDefaultArt(type), token: cleanPath(entry.token) }];
    }));
}

export function resolveArt(config, type) {
    if (!ART_TYPES.includes(type)) return null;
    const entry = normalizeArtConfig(config)[type];
    return { art: entry.art, token: entry.token || entry.art };
}

function placeholders(kind, previous) {
    const type = baseType(kind);
    const kinds = NPC_TYPES.has(type) ? [type, `${type}-synthetic`] : [kind];
    const known = new Set(["", MYSTERY_MAN, systemDefaultArt(type), ...kinds.map(addonDefaultArt)]);
    for (const each of kinds) {
        const before = previous ? resolveArt(previous, each) : null;
        if (before) {
            known.add(before.art);
            known.add(before.token);
        }
    }
    return known;
}

export function isPlaceholderArt(type, src, previous = null) {
    return placeholders(type, previous).has(cleanPath(src));
}

export function placeholderUpdate(actor, config, previous = null) {
    const art = resolveArt(config, actor?.type);
    if (!art) return null;

    const known = placeholders(actor.type, previous);
    const img = cleanPath(actor.img);
    const token = cleanPath(actor.token);
    const replaceArt = known.has(img);
    const unsetToken = !token || token === MYSTERY_MAN;
    const replaceToken = unsetToken ? replaceArt : known.has(token);

    const update = {};
    if (replaceArt && img !== art.art) update.img = art.art;
    if (replaceToken && token !== art.token) update.token = art.token;
    return Object.keys(update).length ? update : null;
}

export function placedTokenUpdate(type, src, config, previous = null) {
    const art = resolveArt(config, type);
    const path = cleanPath(src);
    if (!art || !path || path === art.token || !placeholders(type, previous).has(path)) return null;
    return art.token;
}
