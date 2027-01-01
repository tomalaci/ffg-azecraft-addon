export const MODULE_ID = "ffg-azecraft-addon";
export const SETTINGS = {
    enabled: "preciseDrawing",
    noDragResistance: "preciseDrawingNoDragResistance",
    dynamicSampling: "preciseDrawingDynamicSampling",
    samplingDistance: "preciseDrawingSamplingDistance",
    eyedropper: "preciseDrawingEyedropper",
    convertButton: "preciseDrawingConvertButton"
};

export const MAX_SAMPLE_MS = 75;
export const MIN_SAMPLE_MS = 4;
export const SAMPLE_BUFFER = 30;
export const MIN_SAMPLE_GAP_MS = 8;

export function samplingInterval(speed, distance) {
    if (!(speed > 0)) return MAX_SAMPLE_MS;
    return Math.min(MAX_SAMPLE_MS, Math.max(MIN_SAMPLE_MS, distance / speed / 2));
}

export function averageSpeed(samples) {
    const speeds = [];
    for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1];
        const b = samples[i];
        const dt = b.t - a.t;
        if (dt > 0) speeds.push(Math.hypot(b.x - a.x, b.y - a.y) / dt);
    }
    if (!speeds.length) return 0;
    return speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
}

export class StrokeSampler {
    samples = [];

    reset() {
        this.samples = [];
    }

    add(x, y, t, distance) {
        const last = this.samples.at(-1);
        if (this.samples.length < 2 || t - last.t >= MIN_SAMPLE_GAP_MS) {
            this.samples.push({ x, y, t });
            if (this.samples.length > SAMPLE_BUFFER) this.samples.shift();
        }
        return this.interval(distance);
    }

    interval(distance) {
        if (this.samples.length < 2) return MIN_SAMPLE_MS;
        return samplingInterval(averageSpeed(this.samples), distance);
    }
}

export function pixelToColor([r, g, b, a = 255]) {
    const hex = [r, g, b].map(c => Math.round(c).toString(16).padStart(2, "0")).join("");
    return { color: `#${hex}`, alpha: Math.round((a / 255) * 100) / 100 };
}

/** PIXI's extract un-premultiplies without clamping, so a 255 channel in a half-transparent colour can wrap to 0. */
export function softenFullChannels(color, alpha) {
    if (!(alpha > 0 && alpha < 1)) return color;
    let result = 0;
    for (const shift of [16, 8, 0]) {
        const channel = (color >> shift) & 0xff;
        result |= (channel === 0xff ? 0xfe : channel) << shift;
    }
    return result;
}

export function imageFileName(name) {
    const base = String(name ?? "")
        .trim()
        .replace(/\.webp$/i, "")
        .replace(/[^\p{L}\p{N} _.-]+/gu, "_")
        .replace(/^[.\s]+|[.\s]+$/g, "");
    return base ? `${base}.webp` : "";
}

export function uploadFolder(worldId) {
    return `worlds/${worldId}/converted-drawings`;
}
