/* Ported from Simple Fog 1.4.4 (MIT, see LICENSE). */

export const BRUSH_TYPES = Object.freeze({ ELLIPSE: 0, BOX: 1, ROUNDED_RECT: 2, POLYGON: 3 });

export function hexToWeb(value) {
    return `${value}`.replace("0x", "#");
}

export function pointsToPolygon(points) {
    if (!points?.length) return [];
    const flat = points.flatMap(point => [point.x, point.y]);
    return [...flat, points[0].x, points[0].y];
}

export function sceneOverrides(values, defaults) {
    const set = {};
    const unset = [];
    for (const [key, value] of Object.entries(values ?? {})) {
        const fallback = defaults?.[key];
        const same = value === fallback || (fallback != null && typeof fallback === "object" && fallback.css === value);
        if (value === null || value === undefined || value === "" || same) unset.push(key);
        else set[key] = value;
    }
    return { set, unset };
}
