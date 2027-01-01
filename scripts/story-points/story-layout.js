const GAP = 10;
export const DEFAULT_WIDTH = 330;
export const MIN_WIDTH = 260;
export const NARROW_WIDTH = 240;
const NARROW_MIN = 170;

export function storyPointsBox({ height, controls, hotbar, barLeft, railLeft, railWidth }) {
    const left = Math.round(Number.isFinite(railLeft) ? railLeft : (controls?.left ?? 16));
    const bottom = Math.round(hotbar ? Math.max(GAP, height - hotbar.bottom) : 16);
    let right = left + DEFAULT_WIDTH;
    const hasRail = Number.isFinite(railWidth) && railWidth > 0;
    if (hasRail) right = left + railWidth;
    if (Number.isFinite(barLeft) && barLeft > left) right = hasRail ? Math.min(right, barLeft - GAP) : barLeft - GAP;
    if (hotbar && hotbar.left > left) right = Math.min(right, hotbar.left - GAP);
    const minimum = hasRail ? NARROW_MIN : MIN_WIDTH;
    const width = Math.max(minimum, Math.round(right - left));
    return { left, bottom, width, narrow: width < NARROW_WIDTH };
}
