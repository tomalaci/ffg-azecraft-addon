import { coveredScene } from "./covered-scene.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const GAP = 10;
const IN_USE_FOR = 400;
const USES = ["pointermove", "pointerdown", "wheel", "scroll", "keydown"];

function visibleRect(selector) {
    const node = document.querySelector(selector);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return rect.width && rect.height ? rect : null;
}

export function sceneSpaceRect() {
    const controls = visibleRect("#scene-controls");
    const toolbar = visibleRect("#azecraft-toolbar");
    const sidebar = visibleRect("#sidebar");
    const hotbar = visibleRect("#hotbar");

    let left = (controls?.right ?? 0) + GAP;
    let top = (toolbar?.bottom ?? controls?.top ?? 0) + GAP;
    let right = (sidebar?.left ?? window.innerWidth) - GAP;
    let bottom = (hotbar?.top ?? window.innerHeight) - GAP;

    const dashboard = document.querySelector("#azecraft-mission-dashboard:not(.azd--hidden)");
    const spaceLeft = Number.parseFloat(dashboard?.style.getPropertyValue("--azd-space-left"));
    const spaceBottom = Number.parseFloat(dashboard?.style.getPropertyValue("--azd-space-bottom"));
    if (Number.isFinite(spaceLeft)) left = Math.max(left, spaceLeft + GAP);
    if (Number.isFinite(spaceBottom)) bottom = Math.min(bottom, window.innerHeight - spaceBottom - GAP);
    return {
        left: Math.round(left),
        top: Math.round(top),
        width: Math.max(360, Math.round(right - left)),
        height: Math.max(260, Math.round(bottom - top))
    };
}

export class SceneSpaceApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        classes: ["azecraft-scene-space"],
        window: { resizable: false, minimizable: true }
    };

    #refit = () => this.fit();
    #usedAt = -Infinity;

    get coversScene() {
        return this.rendered && !this.minimized && this.element.ownerDocument === document;
    }

    get inUse() {
        return performance.now() - this.#usedAt < IN_USE_FOR;
    }

    fit() {
        if (!this.rendered || this.minimized) return;
        this.setPosition(sceneSpaceRect());
    }

    setPosition(position = {}) {
        if (this.minimized) return super.setPosition(position);
        return super.setPosition({ ...position, ...sceneSpaceRect() });
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        this.fit();
    }

    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        window.addEventListener("resize", this.#refit);
        document.addEventListener("azecraft:layout", this.#refit);
        for (const type of USES) {
            this.element.addEventListener(type, () => { this.#usedAt = performance.now(); }, { capture: true, passive: true });
        }
        coveredScene.add(this);
        this.fit();
    }

    _onClose(options) {
        window.removeEventListener("resize", this.#refit);
        document.removeEventListener("azecraft:layout", this.#refit);
        coveredScene.remove(this);
        super._onClose(options);
    }

    static toggle() {
        const existing = foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
        if (existing) return existing.close();
        return new this().render({ force: true });
    }
}
