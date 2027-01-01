import { clamp } from "./clean.js";
import { PLAN, bounds } from "./layout-core.js";

const ZOOM = { min: 0.8, max: 10 };
const MARGIN = 2;

export function fitPlan(layout) {
    const { left, top, right, bottom } = bounds(layout);
    const zoom = Math.min(PLAN.width / (right - left + MARGIN), PLAN.height / (bottom - top + MARGIN));
    return { x: (left + right) / 2, y: (top + bottom) / 2, zoom: clamp(zoom, ZOOM.min, ZOOM.max) };
}

export function movePlan(view, dx, dy) {
    return { ...view, x: clamp(view.x + dx, 0, PLAN.width), y: clamp(view.y + dy, 0, PLAN.height) };
}

export function zoomPlan(view, factor, at = view) {
    const zoom = clamp(view.zoom * factor, ZOOM.min, ZOOM.max);
    const kept = view.zoom / zoom;
    return movePlan({ ...view, zoom }, (at.x - view.x) * (1 - kept), (at.y - view.y) * (1 - kept));
}

export function planViewBox({ x, y, zoom }) {
    const [width, height] = [PLAN.width / zoom, PLAN.height / zoom];
    return [x - width / 2, y - height / 2, width, height].join(" ");
}
