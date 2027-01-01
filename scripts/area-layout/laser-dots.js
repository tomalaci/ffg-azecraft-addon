const DOT = 5;
const GLOW = 12;

export function laserCursor(color) {
    const circle = (radius, more = "") => `<circle cx="16" cy="16" r="${radius}" fill="${color}" ${more}/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">${circle(GLOW, 'fill-opacity="0.3"')}${circle(DOT)}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 16 16, crosshair`;
}

function newDot({ userId }) {
    const user = game.users.get(userId);
    const dot = document.createElement("div");
    dot.className = "azal-dot";
    dot.dataset.user = userId;
    dot.style.setProperty("--p", user?.color?.css ?? "#ffffff");
    dot.textContent = user?.name ?? "";
    return dot;
}

/** `glide` smooths a pointer's own movement; without it, dots stay on their spot while the view moves. */
export function drawDots(layer, pointers, { glide }) {
    layer.classList.toggle("azal-glide", glide);
    const old = new Map([...layer.children].map(dot => [dot.dataset.user, dot]));
    for (const pointer of pointers) {
        const dot = old.get(pointer.userId) ?? newDot(pointer);
        old.delete(pointer.userId);
        dot.style.transform = `translate(${pointer.left}px, ${pointer.top}px)`;
        if (!dot.isConnected) layer.append(dot);
    }
    for (const dot of old.values()) dot.remove();
}
