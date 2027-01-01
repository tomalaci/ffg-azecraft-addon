const WATCHED_SELECTORS = [
    "#scene-controls",
    "#scene-navigation-active",
    "#players",
    "#players-active",
    "#hotbar",
    "#sidebar",
    "#destiny-tracker",
    "#azecraft-story-points",
    "#azecraft-toolbar"
];

const GAP = 12;

export const MIN_COLUMN_WIDTH = 180;
export const DEFAULT_COLUMNS = [1 / 2, 1 / 2];

function validColumns(fractions) {
    return Array.isArray(fractions) && fractions.length === DEFAULT_COLUMNS.length && fractions.every(f => Number.isFinite(f) && f > 0)
        ? fractions
        : DEFAULT_COLUMNS;
}

export function clampColumns(fractions, total, min = MIN_COLUMN_WIDTH) {
    const f = validColumns(fractions);
    const n = f.length;
    const sum = f.reduce((a, b) => a + b, 0);

    if (total <= n * min) return f.map(() => total / n);

    const excess = f.map(x => Math.max(0, (x / sum) * total - min));
    const excessSum = excess.reduce((a, b) => a + b, 0);
    const spare = total - n * min;

    return excess.map(e => min + (excessSum ? (e / excessSum) * spare : spare / n));
}

export function moveDivider(fractions, x, total, min = MIN_COLUMN_WIDTH) {
    const [a, b] = clampColumns(fractions, total, min);
    const first = Math.min(Math.max(x, min), a + b - min);
    return [first / total, (a + b - first) / total];
}

function visibleRect(selector) {
    const element = document.querySelector(selector);
    if (!element) return null;

    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    if (getComputedStyle(element).display === "none" || getComputedStyle(element).visibility === "hidden") return null;

    return rect;
}

export const RAIL_LEVELS = [1, 2, 3];
export const LEDGER_LEVELS = [1, 2, 3];
export const FONT_SCALES = [0.5, 0.75, 1, 1.25, 1.5];

export function fontScale(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 1;
    return FONT_SCALES.reduce((best, scale) => (Math.abs(scale - number) < Math.abs(best - number) ? scale : best), 1);
}

export function effectiveLevels({ railLevel = 0, ledgerLevel = 1, autoCompact = false } = {}) {
    const largest = RAIL_LEVELS.at(-1);
    const rail = RAIL_LEVELS.includes(railLevel) ? railLevel : railLevel > largest ? largest : autoCompact ? 2 : 3;
    const ledger = LEDGER_LEVELS.includes(ledgerLevel) ? ledgerLevel : 1;
    return { rail, ledger };
}

export function computeLayout({ width, height, controls, navActive, navExpand, players, destiny, hotbar, sidebar, toolbar }, { railLevel = 0, ledgerLevel = 1, missionCollapsed = false, framed = true, columns = DEFAULT_COLUMNS } = {}) {
    const left = Math.round((controls?.right ?? 0) + GAP);
    const top = Math.round(Math.max(GAP, (navActive?.bottom ?? 0) + 8));
    // starwarsffg's destiny tracker is a movable window: it only limits the rail while docked low.
    const destinyDocked = Boolean(destiny) && destiny.top >= height * 0.6;
    const destinyTop = destinyDocked ? destiny.top : height;
    const bottomLeftTop = Math.min(players?.top ?? height, destinyTop);
    const railBottom = Math.round(Math.max(GAP, height - bottomLeftTop + 8));
    const right = Math.round(sidebar ? Math.max(GAP, width - sidebar.left + GAP) : GAP);
    const bottom = Math.round(hotbar ? Math.max(GAP, height - hotbar.top + 8) : GAP);

    const toggleLeft = Math.round(Math.max(controls?.right ?? 0, navActive?.right ?? 0, navExpand?.right ?? 0) + GAP);
    const toggleTop = Math.round(controls?.top ?? navActive?.top ?? GAP);

    const autoCompact = height < 900 || width - left - right < 1100;
    const levels = effectiveLevels({ railLevel, ledgerLevel, autoCompact });
    const compact = levels.rail <= 2;

    const normalWidth = width >= 2200 ? 480 : width >= 1600 ? 420 : 340;
    const compactWidth = Math.min(normalWidth, 280);
    const railWidth = { 1: Math.round(compactWidth * 2 / 3), 2: compactWidth }[levels.rail] ?? normalWidth;

    const normalHeight = height >= 1300 ? 260 : height >= 1000 ? 220 : 180;
    const ledgerHeight = {
        1: normalHeight,
        2: Math.max(normalHeight, Math.round(height / 2 - bottom)),
        3: Math.max(normalHeight, height - bottom - Math.max(top, toolbar ? Math.round(toolbar.bottom + toolbar.height + 8) : 0))
    }[levels.ledger];
    const missionHeight = missionCollapsed ? 34 : ledgerHeight;

    const railEnd = framed
        ? (destinyDocked ? railBottom : Math.max(railBottom, bottom + missionHeight))
        : railBottom;

    const barLeft = left + railWidth + GAP + (framed ? GAP : 0);
    const barRight = width - (framed ? Math.max(GAP, right) : right);
    const barWidth = Math.max(0, barRight - barLeft);
    const [col1] = clampColumns(columns, barWidth).map(Math.round);

    const spaceLeft = left + railWidth + GAP;
    const spaceBottom = bottom + (missionCollapsed ? 34 : normalHeight) + GAP;

    return {
        compact,
        railLevel: levels.rail,
        ledgerLevel: levels.ledger,
        values: {
            "--azd-left": `${left}px`,
            "--azd-top": `${top}px`,
            "--azd-rail-bottom": `${railEnd}px`,
            "--azd-right": `${right}px`,
            "--azd-bottom": `${bottom}px`,
            "--azd-rail-width": `${railWidth}px`,
            "--azd-mission-height": `${missionHeight}px`,
            "--azd-toggle-left": `${toggleLeft}px`,
            "--azd-toggle-top": `${toggleTop}px`,
            "--azd-bar-left": `${barLeft}px`,
            "--azd-bar-width": `${barWidth}px`,
            "--azd-col-1": `${col1}px`,
            "--azd-col-2": `${barWidth - col1}px`,
            "--azd-space-left": `${spaceLeft}px`,
            "--azd-space-bottom": `${spaceBottom}px`
        },
        bar: { left: barLeft, width: barWidth }
    };
}

export function measureUI() {
    return {
        width: window.innerWidth,
        height: window.innerHeight,
        controls: visibleRect("#scene-controls"),
        navActive: visibleRect("#scene-navigation-active"),
        navExpand: visibleRect("#scene-navigation-expand"),
        players: document.body.classList.contains("aztb-players-managed") ? null : visibleRect("#players-active") ?? visibleRect("#players"),
        destiny: visibleRect("#azecraft-story-points") ?? visibleRect("#destiny-tracker"),
        hotbar: visibleRect("#hotbar"),
        sidebar: visibleRect("#sidebar"),
        toolbar: visibleRect("#azecraft-toolbar")
    };
}

export class LayoutWatcher {
    last = null;
    #element;
    #getOptions;
    #frame = null;
    #observer = null;
    #hookIds = [];
    #onResize = () => this.schedule();

    constructor(element, getOptions) {
        this.#element = element;
        this.#getOptions = getOptions;
    }

    start() {
        this.#observer = new ResizeObserver(() => this.schedule());

        for (const selector of WATCHED_SELECTORS) {
            const element = document.querySelector(selector);
            if (element) this.#observer.observe(element);
        }

        window.addEventListener("resize", this.#onResize);

        for (const hook of ["collapseSidebar", "collapseSceneNavigation", "renderSceneNavigation", "renderPlayers", "renderHotbar"]) {
            this.#hookIds.push([hook, Hooks.on(hook, () => this.schedule())]);
        }

        document.querySelector("#sidebar")?.addEventListener("transitionend", this.#onResize);
        this.apply();
    }

    stop() {
        if (this.#frame) cancelAnimationFrame(this.#frame);
        this.#frame = null;
        this.#observer?.disconnect();
        this.#observer = null;
        window.removeEventListener("resize", this.#onResize);
        document.querySelector("#sidebar")?.removeEventListener("transitionend", this.#onResize);

        for (const [hook, id] of this.#hookIds) Hooks.off(hook, id);
        this.#hookIds = [];
    }

    schedule() {
        if (this.#frame) return;
        this.#frame = requestAnimationFrame(() => {
            this.#frame = null;
            this.apply();
        });
    }

    apply() {
        if (!this.#element?.isConnected) return;

        const result = computeLayout(measureUI(), this.#getOptions());
        const { compact, values, railLevel, ledgerLevel } = result;
        this.last = result;

        for (const [name, value] of Object.entries(values)) {
            this.#element.style.setProperty(name, value);
        }

        this.#element.classList.toggle("azd--compact", compact);
        for (const level of RAIL_LEVELS) this.#element.classList.toggle(`azd--rail-${level}`, railLevel === level);
        for (const level of LEDGER_LEVELS) this.#element.classList.toggle(`azd--ledger-${level}`, ledgerLevel === level);
        document.dispatchEvent(new CustomEvent("azecraft:layout"));
    }
}

export function frameWindow(ui, options = {}) {
    const { values } = computeLayout(ui, options);
    const px = name => Number.parseFloat(values[name]);
    const left = px("--azd-left") + px("--azd-rail-width") + GAP;
    const right = ui.width - Math.max(0, px("--azd-right") - GAP);
    const bottom = ui.height - (px("--azd-bottom") + px("--azd-mission-height") + GAP);
    return { left, top: 0, right, bottom };
}

export async function fitSceneToFrame(options = {}) {
    const rect = canvas?.dimensions?.sceneRect;
    if (!canvas?.ready || !rect) return;

    const view = frameWindow(measureUI(), options);
    const width = Math.max(100, view.right - view.left);
    const height = Math.max(100, view.bottom - view.top);
    const margin = 0.98;
    const limits = CONFIG.Canvas ?? {};
    const scale = Math.min(limits.maxZoom ?? 3, Math.max(limits.minZoom ?? 0.1, Math.min(width / rect.width, height / rect.height) * margin));

    // animatePan centres a world point on the screen; offset it so it centres in the frame window.
    const offsetX = (view.left + view.right) / 2 - window.innerWidth / 2;
    const offsetY = (view.top + view.bottom) / 2 - window.innerHeight / 2;
    await canvas.animatePan({
        x: rect.x + rect.width / 2 - offsetX / scale,
        y: rect.y + rect.height / 2 - offsetY / scale,
        scale,
        duration: 250
    });
}
