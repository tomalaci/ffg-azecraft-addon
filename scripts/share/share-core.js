export const MAX_BYTES = 600 * 1024;
export const START_SIDE = 1600;
export const MIN_SIDE = 600;
export const QUALITY = 0.82;

export function sideSteps(longest, start = START_SIDE, min = MIN_SIDE) {
    const steps = [];
    let side = Math.min(longest, start);
    while (side > min) {
        steps.push(Math.round(side));
        side *= 0.8;
    }
    steps.push(Math.min(longest, min));
    return [...new Set(steps)];
}

export function scaled(width, height, side) {
    const longest = Math.max(width, height);
    if (!longest) return { width: 0, height: 0 };
    const scale = Math.min(1, side / longest);
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function recipients(everyone, chosen, senderId) {
    if (everyone) return null;
    return [...new Set(chosen)].filter(id => id && id !== senderId);
}

export function isFor(message, userId) {
    if (!message || message.from === userId) return false;
    return message.to === null || (Array.isArray(message.to) && message.to.includes(userId));
}

export function imageLink(text) {
    const value = String(text ?? "").trim();
    if (!value || /\s/.test(value)) return null;
    if (/^https?:\/\/\S+$/i.test(value)) return value;
    if (/^[\w%./-]+\.(png|jpe?g|webp|gif|avif|svg|bmp)$/i.test(value)) return value;
    return null;
}

export function shareTitle(senderName, caption) {
    const text = String(caption ?? "").trim();
    return text ? `Shared by ${senderName}: ${text}` : `Shared by ${senderName}`;
}

export function dataUrlBytes(dataUrl) {
    return String(dataUrl ?? "").length;
}

export function shareToLabel(everyone, chosenCount) {
    if (everyone) return "everyone online";
    return chosenCount === 1 ? "the 1 person chosen" : `the ${chosenCount} people chosen`;
}
