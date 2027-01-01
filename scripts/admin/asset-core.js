import { plainPath, urlPath, withoutQuery } from "../paths.js";

export const ASSET_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "avif", "svg", "bmp", "webm", "mp4", "m4v", "ogg", "oga", "mp3", "wav", "flac", "m4a", "opus"];
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp"]);
const CONVERTIBLE = new Set(["png", "jpg", "jpeg", "bmp", "avif"]);

const EXT = `\\.(?:${ASSET_EXTENSIONS.join("|")})`;
const WHOLE_PATH = new RegExp(`^[^"'<>\\n\\\\]+?${EXT}(?:[?#][^"'<>\\s]*)?$`, "i");
const QUOTED_PATH = new RegExp(`(["'])([^"'<>\\n\\\\]*?${EXT})(?:[?#][^"'<>\\s]*)?\\1`, "gi");
const BARE_PATH = new RegExp(`[^"'\\s<>()=,\\\\]+?${EXT}(?=["'\\s<>),?#\\\\]|$)`, "gi");

export function extension(path) {
    return withoutQuery(path).split(".").pop()?.toLowerCase() ?? "";
}

export function isImage(path) {
    return IMAGE_EXTENSIONS.has(extension(path));
}

export function isConvertible(path) {
    return CONVERTIBLE.has(extension(path));
}

const MEDIA_EXTENSIONS = new Set(ASSET_EXTENSIONS);
const DATABASE_FOLDER = /(^|\/)(worlds\/[^/]+\/data|packs)\//;

export function isUnusedCandidate(path) {
    const plain = decodePath(path).replace(/^\/+/, "");
    return MEDIA_EXTENSIONS.has(extension(plain)) && !DATABASE_FOLDER.test(plain);
}

export function decodePath(path) {
    return plainPath(path);
}

function cleanPath(path) {
    return decodePath(withoutQuery(path.trim())).replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, "").replace(/^\/+/, "");
}

const DATA_URI = /data:[^"'\s)]*/gi;
const MAX_PATH_LENGTH = 1024;
const TOO_LONG_FOR_A_PATH = new RegExp(`[^\\s"'<>()]{${MAX_PATH_LENGTH + 1},}`, "g");

export function extractAssetPaths(text) {
    let value = String(text ?? "");
    if (value.length > MAX_PATH_LENGTH) value = value.replace(DATA_URI, " ").replace(TOO_LONG_FOR_A_PATH, " ");
    const trimmed = value.trim();
    if (WHOLE_PATH.test(trimmed)) return [cleanPath(trimmed)];
    const found = new Set();
    for (const match of value.matchAll(QUOTED_PATH)) found.add(cleanPath(match[2]));
    for (const match of value.matchAll(BARE_PATH)) found.add(cleanPath(match[0]));
    return [...found].filter(Boolean);
}

export function collectAssetPaths(data) {
    const found = new Set();
    const walk = (value, depth) => {
        if (typeof value === "string") {
            for (const path of extractAssetPaths(value)) found.add(path);
            const text = value.trim();
            if (depth < 8 && /^[[{"]/.test(text)) {
                try {
                    walk(JSON.parse(text), depth + 1);
                } catch {
                    // Not JSON.
                }
            }
        } else if (Array.isArray(value)) {
            for (const item of value) walk(item, depth);
        } else if (value && typeof value === "object") {
            for (const [key, item] of Object.entries(value)) {
                for (const path of extractAssetPaths(key)) found.add(path);
                walk(item, depth);
            }
        }
    };
    walk(data, 0);
    return found;
}

function pathForms(path) {
    const plain = decodePath(path).replace(/^\/+/, "");
    const forms = new Set([plain, urlPath(plain), encodeURI(plain)]);
    return [...forms].flatMap(form => [`/${form}`, form]);
}

export function replacePathInString(value, oldPath, newPath) {
    if (typeof value !== "string" || !value) return value;
    let result = value;
    const plainNew = decodePath(newPath).replace(/^\/+/, "");
    for (const form of pathForms(oldPath)) {
        if (!result.includes(form)) continue;
        const encoded = form !== decodePath(form);
        const slash = form.startsWith("/") ? "/" : "";
        const target = slash + (encoded ? urlPath(plainNew) : plainNew);
        const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        result = result.replace(new RegExp(`(^|[^A-Za-z0-9_./%-])${escaped}(?![A-Za-z0-9_%/-]|\\.[A-Za-z0-9])`, "g"), (_, lead) => lead + target);
    }
    return result;
}

export function replacePathDeep(data, oldPath, newPath, prefix = "") {
    const changed = [];
    const walk = (value, key) => {
        if (typeof value === "string") {
            const next = replacePathInString(value, oldPath, newPath);
            if (next !== value) changed.push(key);
            return next;
        }
        if (Array.isArray(value)) return value.map((item, index) => walk(item, `${key}.${index}`));
        if (value && typeof value === "object") {
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, key ? `${key}.${k}` : k)]));
        }
        return value;
    };
    const result = walk(data, prefix);
    return { data: result, changed };
}

export function mentionsPath(text, path) {
    return pathForms(path).some(form => String(text ?? "").includes(form));
}

export function optimizedPath(path, { withExtension = false } = {}) {
    const plain = decodePath(path);
    const slash = plain.lastIndexOf("/");
    const dir = slash >= 0 ? plain.slice(0, slash) : "";
    const file = withExtension ? plain.slice(slash + 1) : plain.slice(slash + 1).replace(/\.[^.]+$/, "");
    return { directory: dir, name: `${file}.optimized.webp`, path: `${dir ? `${dir}/` : ""}${file}.optimized.webp` };
}

export function movedPath(path, folder) {
    const name = decodePath(path).split("/").pop();
    const dir = decodePath(folder).replace(/^\/+|\/+$/g, "");
    return dir ? `${dir}/${name}` : name;
}

export function isInside(path, root) {
    const p = decodePath(path).replace(/^\/+/, "");
    const r = decodePath(root).replace(/^\/+|\/+$/g, "");
    return !r || p === r || p.startsWith(`${r}/`);
}
