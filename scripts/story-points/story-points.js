import { storyPointsBox } from "./story-layout.js";
import { readSquads, readActiveSquad } from "../mission-dashboard/squads.js";
import { SIDES, shiftPool, switchSquadPool, fromSystemPool, poolCapacity, poolSegments, resizePool, squadShare, toSystemPool, usePoint } from "./story-pool.js";

const MODULE_ID = "ffg-azecraft-addon";
const SYSTEM_ID = "starwarsffg";
const TEMPLATE = `modules/${MODULE_ID}/templates/story-points.hbs`;
const SETTINGS = {
    enabled: "storyPointsEnabled",
    squadName: "storyPointsSquadName",
    threatName: "storyPointsThreatName",
    bySquad: "storyPointsBySquad"
};

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function names() {
    return {
        squad: game.settings.get(MODULE_ID, SETTINGS.squadName) || "Destiny",
        threat: game.settings.get(MODULE_ID, SETTINGS.threatName) || "Doom"
    };
}

function readPool() {
    return fromSystemPool(game.settings.get(SYSTEM_ID, "dPoolLight"), game.settings.get(SYSTEM_ID, "dPoolDark"));
}

function visibleRect(selector) {
    const element = document.querySelector(selector);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return rect.width || rect.height ? rect : null;
}

const SOCKET = `module.${MODULE_ID}`;

async function writePool(pool) {
    const { light, dark } = toSystemPool(pool);
    await game.settings.set(SYSTEM_ID, "dPoolLight", light);
    await game.settings.set(SYSTEM_ID, "dPoolDark", dark);
}

// Spends and squad switches read the pool and then write it: one at a time, or they lose points or hit the wrong squad.
let poolQueue = Promise.resolve();
function applyUse(side, userId) {
    const run = async () => {
        const label = names();
        const next = usePoint(readPool(), side);
        const author = game.users.get(userId) ?? game.user;
        if (!next) {
            await ChatMessage.create({
                content: `<div class="azsp-chat azsp-chat--${side}"><div class="azsp-chat-body">No ${foundry.utils.escapeHTML(label[side])} story points left: ${foundry.utils.escapeHTML(author.name)}'s spend did not go through.</div></div>`,
                whisper: [author.id, ...ChatMessage.getWhisperRecipients("GM").map(user => user.id)]
            });
            return;
        }
        await writePool(next);
        const other = side === SIDES.squad ? SIDES.threat : SIDES.squad;
        await ChatMessage.create({
            author: author.id,
            content: `<div class="azsp-chat azsp-chat--${side}">
                <div class="azsp-chat-title">${foundry.utils.escapeHTML(label[side])} story point used</div>
                <div class="azsp-chat-body">It passes to ${foundry.utils.escapeHTML(label[other])}.</div>
                <div class="azsp-chat-pool"><span class="azsp-squad">${foundry.utils.escapeHTML(label.squad)} ${next.squad}</span> · <span class="azsp-threat">${foundry.utils.escapeHTML(label.threat)} ${next.threat}</span></div>
            </div>`
        });
    };
    poolQueue = poolQueue.then(run, run);
    return poolQueue;
}

function syncSquadPool() {
    const run = async () => {
        if (game.user !== game.users.activeGM) return;
        const active = readActiveSquad();
        if (!active) return;
        const step = switchSquadPool(game.settings.get(MODULE_ID, SETTINGS.bySquad), readPool(), active.id, readSquads().map(squad => squad.id));
        if (!step.changed) return;
        // Save the old pool first: if loading the new one fails, nothing is lost.
        await game.settings.set(MODULE_ID, SETTINGS.bySquad, step.store);
        if (step.pool) await writePool(step.pool);
    };
    poolQueue = poolQueue.then(run, run);
    return poolQueue;
}

export class StoryPointsApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "azecraft-story-points",
        tag: "section",
        classes: ["azsp"],
        window: { frame: false, positioned: false },
        actions: {
            use: StoryPointsApp.#onUse,
            adjust: StoryPointsApp.#onAdjust,
            resize: StoryPointsApp.#onResizePool,
        }
    };

    static PARTS = {
        bar: { template: TEMPLATE }
    };

    #observer = null;
    #onResize = () => this.#position();

    _insertElement(element) {
        const existing = document.getElementById(element.id);
        if (existing) existing.replaceWith(element);
        else document.getElementById("interface").prepend(element);
    }

    async _prepareContext() {
        const pool = readPool();
        const label = names();
        const isGM = game.user.isGM;

        return {
            isGM,
            pool,
            label,
            segments: poolSegments(pool).map((side, index, all) => ({
                side,
                edge: side === SIDES.squad ? all[index + 1] !== SIDES.squad : all[index - 1] !== SIDES.threat
            })),
            empty: pool.squad + pool.threat === 0,
            capacity: poolCapacity(pool),
            squadPercent: Math.round(squadShare(pool) * 100),
            canUseSquad: pool.squad > 0,
            canUseThreat: isGM && pool.threat > 0
        };
    }

    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this.#observer = new ResizeObserver(this.#onResize);
        for (const id of ["players", "players-active", "hotbar"]) {
            const element = document.getElementById(id);
            if (element) this.#observer.observe(element);
        }
        window.addEventListener("resize", this.#onResize);
        document.addEventListener("azecraft:layout", this.#onResize);
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        this.#position();
    }

    _onClose(options) {
        this.#observer?.disconnect();
        window.removeEventListener("resize", this.#onResize);
        document.removeEventListener("azecraft:layout", this.#onResize);
        super._onClose(options);
    }

    #position() {
        const element = this.element;
        if (!element) return;
        const dashboard = document.querySelector("#azecraft-mission-dashboard:not(.azd--hidden)");
        const barLeft = dashboard ? parseFloat(dashboard.style.getPropertyValue("--azd-bar-left")) : NaN;
        const railLeft = dashboard ? parseFloat(dashboard.style.getPropertyValue("--azd-left")) : NaN;
        const railWidth = dashboard ? parseFloat(dashboard.style.getPropertyValue("--azd-rail-width")) : NaN;
        const box = storyPointsBox({
            width: window.innerWidth,
            height: window.innerHeight,
            controls: visibleRect("#scene-controls"),
            hotbar: visibleRect("#hotbar"),
            barLeft,
            railLeft,
            railWidth
        });
        element.style.setProperty("--azsp-left", `${box.left}px`);
        element.style.setProperty("--azsp-bottom", `${box.bottom}px`);
        element.style.setProperty("--azsp-width", `${box.width}px`);
        element.classList.toggle("azsp--narrow", box.narrow);
    }

    static async #onUse(event, target) {
        const side = target.dataset.side;
        if (side === SIDES.threat && !game.user.isGM) return;

        if (!usePoint(readPool(), side)) {
            ui.notifications.warn(`No ${names()[side]} story points left.`);
            return;
        }

        if (game.user.isGM) {
            await applyUse(side, game.user.id);
            return;
        }
        if (!game.users.activeGM) {
            ui.notifications.warn("A GM needs to be online to use a story point.");
            return;
        }
        game.socket.emit(SOCKET, { type: "useStoryPoint", side });
    }

    static async #onAdjust(event, target) {
        if (!game.user.isGM) return;
        await writePool(shiftPool(readPool(), target.dataset.side, Number(target.dataset.delta)));
    }

    static async #onResizePool(event, target) {
        if (!game.user.isGM) return;
        await writePool(resizePool(readPool(), Number(target.dataset.delta)));
    }

}

function overrideSystemWording() {
    const label = names();
    const set = (key, value) => foundry.utils.setProperty(game.i18n.translations, key, value);
    set("SWFFG.Lightside", label.squad);
    set("SWFFG.Darkside", label.threat);
    set("SWFFG.DestinyPool", "Story Points");
    set("SWFFG.RequestDestinyRoll", "Request story point roll");
    set("SWFFG.DestinyPoolRoll", "Click here to roll for starting story points");
    set("SWFFG.DestinyAlreadyRolled", "You have already rolled for story points!");
    set("SWFFG.DestinyFlipMessage", "Story point used");
    set("SWFFG.DestinyTrackerHint", "Story points");
}

let app = null;

export function initStoryPoints() {
    const reload = () => foundry.utils.debouncedReload?.() ?? window.location.reload();

    game.settings.register(MODULE_ID, SETTINGS.enabled, {
        name: "Mass Effect story points",
        hint: "Replace the Star Wars Light/Dark destiny tracker with the Mass Effect story point bar. The system's pool and rules are unchanged.",
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        onChange: reload
    });
    game.settings.register(MODULE_ID, SETTINGS.squadName, {
        name: "Story points: players' side name",
        hint: "Points the players can spend for a story advantage (the system's Light side).",
        scope: "world",
        config: true,
        type: String,
        default: "Destiny",
        onChange: reload
    });
    game.settings.register(MODULE_ID, SETTINGS.threatName, {
        name: "Story points: GM's side name",
        hint: "Points the GM can spend for story setbacks (the system's Dark side).",
        scope: "world",
        config: true,
        type: String,
        default: "Doom",
        onChange: reload
    });

    game.settings.register(MODULE_ID, SETTINGS.bySquad, {
        scope: "world",
        config: false,
        type: Object,
        default: {}
    });

    Hooks.once("ready", () => syncSquadPool());
    for (const hook of ["updateSetting", "createSetting"]) {
        Hooks.on(hook, setting => {
            if (setting.key === `${MODULE_ID}.activeSquadId` || setting.key === `${MODULE_ID}.squads`) syncSquadPool();
        });
    }

    Hooks.once("setup", () => {
        if (!game.settings.get(MODULE_ID, SETTINGS.enabled)) return;
        overrideSystemWording();
        foundry.applications.handlebars.loadTemplates([TEMPLATE]);
    });

    Hooks.once("ready", () => {
        if (!game.settings.get(MODULE_ID, SETTINGS.enabled)) return;
        // The player is Foundry's senderId, never a user id from the message, which any client can forge.
        game.socket.on(SOCKET, (data, senderId) => {
            if (data?.type !== "useStoryPoint" || game.user !== game.users.activeGM) return;
            const player = game.users.get(senderId);
            if (!player || data.side !== SIDES.squad) return;
            applyUse(SIDES.squad, player.id);
        });
        document.body.classList.add("azsp-active");
        app = new StoryPointsApp();
        app.render({ force: true });
    });

    Hooks.on("updateSetting", setting => {
        if (setting.key === `${SYSTEM_ID}.dPoolLight` || setting.key === `${SYSTEM_ID}.dPoolDark`) app?.render();
    });
    Hooks.on("createSetting", setting => {
        if (setting.key === `${SYSTEM_ID}.dPoolLight` || setting.key === `${SYSTEM_ID}.dPoolDark`) app?.render();
    });
}
