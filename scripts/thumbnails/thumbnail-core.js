export const MIN_BYTES = 600 * 1024;
export const MIN_SIDE = 2000;
export const MAX_SIDE = 1400;
export const QUALITY = 0.85;

import { plainPath, withoutQuery } from "../paths.js";

const SKIP_EXTENSIONS = /\.(svg|gif|webm|mp4)$/i;

export function normalizeSrc(src, origin = "") {
    let path = String(src ?? "").trim();
    if (!path || path.startsWith("data:") || path.startsWith("blob:")) return "";
    if (origin && path.startsWith(origin)) path = path.slice(origin.length);
    if (/^[a-z]+:\/\//i.test(path)) return "";
    return plainPath(withoutQuery(path).replace(/^\/+/, ""));
}

export function isCandidatePath(src) {
    const path = normalizeSrc(src);
    return Boolean(path) && !SKIP_EXTENSIONS.test(path) && !path.includes("/azecraft-thumbs/") && !path.endsWith(".thumb.webp");
}

const PACKAGE_ROOTS = /^(modules|systems|icons|ui|cards|fonts|scripts|lang|common|client|css|sounds|nue)\//;

export function worthCopying({ bytes = 0, width = 0, height = 0 } = {}) {
    return bytes >= MIN_BYTES || Math.max(width, height) >= MIN_SIDE;
}

export function copySize(width, height, maxSide = MAX_SIDE) {
    const longest = Math.max(width, height);
    if (!longest) return { width: 0, height: 0 };
    const scale = Math.min(1, maxSide / longest);
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function hash(text) {
    let h = 0x811c9dc5;
    for (const char of String(text)) {
        h ^= char.codePointAt(0);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
}

export function copyPath(worldId, src, taken = new Set()) {
    const path = normalizeSrc(src);
    const slash = path.lastIndexOf("/");
    const file = path.slice(slash + 1).replace(/\.[^.]+$/, "") || "image";
    if (slash > 0 && !PACKAGE_ROOTS.test(path)) {
        const directory = path.slice(0, slash);
        const name = taken.has(`${directory}/${file}.thumb.webp`) ? `${path.slice(slash + 1)}.thumb.webp` : `${file}.thumb.webp`;
        return { directory, name };
    }
    const base = file.replace(/[^a-z0-9_-]+/gi, "-").slice(0, 40) || "image";
    return { directory: `worlds/${worldId}/azecraft-thumbs`, name: `${hash(path)}-${base}.webp` };
}

export function lookup(registry, src, origin = "") {
    const entry = registry?.[normalizeSrc(src, origin)];
    return entry?.thumb ?? null;
}

export function originalOf(registry, src, origin = "") {
    const path = normalizeSrc(src, origin);
    if (!path) return null;
    for (const [original, entry] of Object.entries(registry ?? {})) {
        if (entry?.thumb && normalizeSrc(entry.thumb) === path) return original;
    }
    return null;
}
