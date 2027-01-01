export const NAME_MAX = 60;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function int(value, min, max, fallback = min) {
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? clamp(number, min, max) : fallback;
}

export const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
export const cleanId = value => (typeof value === "string" && /^[\w-]{1,32}$/.test(value) ? value : null);
export const list = value => (Array.isArray(value) ? value : []);

export function uniqueById(entries) {
    const seen = new Set();
    return entries.filter(entry => entry && !seen.has(entry.id) && seen.add(entry.id));
}
