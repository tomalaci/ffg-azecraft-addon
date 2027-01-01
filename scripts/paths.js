// Foundry returns and stores user-data paths URL-encoded ("Mass%20Effect"), while people type them plain.

export function withoutQuery(path) {
    return String(path ?? "").replace(/[?#][^/.]*$/, "");
}

export function plainPath(path) {
    const text = String(path ?? "");
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}

export function urlPath(path) {
    return plainPath(path).split("/").map(part => encodeURIComponent(part).replace(/'/g, "%27")).join("/");
}
