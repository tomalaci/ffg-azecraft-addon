import { MODULE_ID, SETTINGS, TEMPLATE_ROOT } from "./constants.js";
import { isDashboardEnabled, setDashboardEnabled } from "./dashboard-state.js";
import { DashboardController } from "./controller.js";
import { DashboardHelpApp } from "./help-app.js";
import { ensureLedgerFolders } from "./ledgers.js";
import { ensureSquads } from "./squads.js";
import { ensureTrackers } from "./trackers.js";

// Foundry's loadTemplates registers each key as a Handlebars partial name.
const TEMPLATES = Object.fromEntries(
    ["frame", "dividers", "header", "rail", "card", "mission", "intel", "dashboard-config", "campaign", "help"]
        .map(name => `${TEMPLATE_ROOT}/${name}.hbs`)
        .map(path => [path, path])
);
TEMPLATES["azd-page-state"] = `${TEMPLATE_ROOT}/page-state.hbs`;
TEMPLATES["azd-panel-tools"] = `${TEMPLATE_ROOT}/panel-tools.hbs`;
TEMPLATES["azd-ledger-bar"] = `${TEMPLATE_ROOT}/ledger-bar.hbs`;

let controller = null;

function registerSettings() {
    game.settings.register(MODULE_ID, SETTINGS.hidden, {
        name: "Hide mission dashboard",
        hint: "Hide the mission dashboard on this computer. The Dashboard button next to the Scene list shows it again.",
        scope: "client",
        config: true,
        type: Boolean,
        default: false,
        onChange: () => {
            controller?.app?.applyPreferences();
            Hooks.callAll("azecraftDashboardChanged");
        }
    });

    game.settings.register(MODULE_ID, SETTINGS.compact, {
        name: "Mission dashboard compact cards (legacy)",
        scope: "client",
        config: false,
        type: String,
        default: "auto"
    });

    game.settings.register(MODULE_ID, SETTINGS.railLevel, {
        name: "Squad rail size",
        hint: "Also changed with the arrows at the top of the squad rail. Auto uses compact cards on small screens.",
        scope: "client",
        config: true,
        type: Number,
        choices: { 0: "Auto", 1: "Smallest", 2: "Compact", 3: "Normal" },
        default: 0,
        onChange: () => {
            controller?.app?.applyPreferences();
            controller?.refresh("header", "rail");
        }
    });

    game.settings.register(MODULE_ID, SETTINGS.ledgerLevel, {
        name: "Mission panel size",
        scope: "client",
        config: false,
        type: Number,
        default: 1,
        onChange: () => {
            controller?.app?.applyPreferences();
            controller?.refresh("header", "rail");
        }
    });

    game.settings.register(MODULE_ID, SETTINGS.ledgerFont, {
        name: "Mission panel text size",
        hint: "Text size in Current Mission and Key Intel. Also changed with the A / A bars next to the panel size arrows.",
        scope: "client",
        config: true,
        type: Number,
        choices: { 0.5: "50%", 0.75: "75%", 1: "100%", 1.25: "125%", 1.5: "150%" },
        default: 1,
        onChange: () => controller?.app?.applyPreferences()
    });

    game.settings.register(MODULE_ID, SETTINGS.style, {
        name: "Mission dashboard style",
        hint: "Framed: the squad column and mission bar form a solid frame around the map. Floating: separate panels over the map.",
        scope: "client",
        config: true,
        type: String,
        choices: { framed: "Framed", floating: "Floating panels" },
        default: "framed",
        onChange: () => controller?.app?.applyPreferences()
    });

    game.settings.register(MODULE_ID, SETTINGS.columns, {
        name: "Mission tab widths",
        scope: "client",
        config: false,
        type: Array,
        default: [1 / 2, 1 / 2],
        onChange: () => controller?.app?.applyPreferences()
    });

    game.settings.register(MODULE_ID, SETTINGS.missionCollapsed, {
        name: "Collapse mission panels",
        scope: "client",
        config: false,
        type: Boolean,
        default: false,
        onChange: () => {
            controller?.app?.applyPreferences();
            controller?.refresh("header");
        }
    });

    game.settings.register(MODULE_ID, SETTINGS.showOnAllScenes, {
        name: "Show mission dashboard on every Scene",
        hint: "Show the campaign dashboard on all Scenes, including new ones. A GM can still hide it on a single Scene in its dashboard configuration. When off, it only shows on Scenes where a GM enabled it.",
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        onChange: () => controller?.sync()
    });

    game.settings.register(MODULE_ID, SETTINGS.campaignDashboard, {
        name: "Campaign dashboard (legacy)",
        scope: "world",
        config: false,
        type: Object,
        default: {}
    });

    game.settings.register(MODULE_ID, SETTINGS.squads, {
        name: "Mission dashboard squads",
        scope: "world",
        config: false,
        type: Object,
        default: {},
        onChange: () => controller?.sync()
    });

    game.settings.register(MODULE_ID, SETTINGS.activeSquad, {
        name: "Active squad",
        scope: "world",
        config: false,
        type: String,
        default: "",
        onChange: () => controller?.sync()
    });

    game.settings.register(MODULE_ID, SETTINGS.ledgerChoices, {
        name: "Last active mission ledgers",
        scope: "client",
        config: false,
        type: Object,
        default: {},
        onChange: () => controller?.refresh("mission", "intel", "header")
    });

    for (const [key, name] of [[SETTINGS.ledger, "Reputation tracker"], [SETTINGS.resourcesLedger, "Resources tracker"]]) {
        game.settings.register(MODULE_ID, key, {
            name,
            scope: "world",
            config: false,
            type: String,
            default: "",
            onChange: () => controller?.onTrackerSettingChanged()
        });
    }
}

function registerKeybindings() {
    game.keybindings.register(MODULE_ID, "toggleDashboard", {
        name: "Toggle mission dashboard",
        hint: "Show or hide the mission dashboard on this computer.",
        editable: [],
        onDown: () => {
            game.settings.set(MODULE_ID, SETTINGS.hidden, !game.settings.get(MODULE_ID, SETTINGS.hidden));
            return true;
        }
    });
}

function registerIntegrations() {
    Hooks.on("getSceneContextOptions", (_app, options) => {
        const sceneFrom = li => game.scenes.get(li.closest("[data-entry-id]")?.dataset.entryId);

        options.push({
            name: "Configure Mission Dashboard",
            icon: '<i class="fa-solid fa-satellite-dish"></i>',
            condition: () => game.user.isGM,
            callback: li => {
                const scene = sceneFrom(li);
                if (scene) controller.openConfig(scene);
            }
        }, {
            name: "Hide Mission Dashboard on this Scene",
            icon: '<i class="fa-solid fa-eye-slash"></i>',
            condition: li => game.user.isGM && isDashboardEnabled(sceneFrom(li)),
            callback: li => setDashboardEnabled(sceneFrom(li), false)
        }, {
            name: "Show Mission Dashboard on this Scene",
            icon: '<i class="fa-solid fa-eye"></i>',
            condition: li => game.user.isGM && !isDashboardEnabled(sceneFrom(li)),
            callback: li => setDashboardEnabled(sceneFrom(li), true)
        });
    });

    Hooks.on("getHeaderControlsSceneConfig", (app, controls) => {
        if (!game.user.isGM) return;
        controls.push({
            icon: "fa-solid fa-satellite-dish",
            label: "Mission Dashboard",
            action: "azecraftMissionDashboard",
            onClick: () => controller.openConfig(app.document)
        });
    });
}

async function migrateCompact() {
    const compact = game.settings.get(MODULE_ID, SETTINGS.compact);
    if (compact === "auto") return;
    if (game.settings.get(MODULE_ID, SETTINGS.railLevel) === 0) {
        await game.settings.set(MODULE_ID, SETTINGS.railLevel, compact === "always" ? 2 : 3);
    }
    await game.settings.set(MODULE_ID, SETTINGS.compact, "auto");
}

export function initMissionDashboard() {
    registerSettings();
    registerKeybindings();
    registerIntegrations();

    controller = new DashboardController();
    controller.registerHooks();

    Hooks.once("setup", () => foundry.applications.handlebars.loadTemplates(TEMPLATES));

    Hooks.once("ready", migrateCompact);

    Hooks.once("ready", async () => {
        if (!game.users.activeGM?.isSelf) return;
        try {
            await ensureLedgerFolders();
            await ensureSquads();
            await ensureTrackers();
        } catch (error) {
            console.warn("Azecraft | Mission dashboard setup failed", error);
        }
    });

    const module = game.modules.get(MODULE_ID);
    module.api = {
        ...(module.api ?? {}),
        missionDashboard: {
            controller,
            configure: (scene = game.scenes.viewed) => controller.openConfig(scene),
            enable: (scene = game.scenes.viewed) => setDashboardEnabled(scene, true),
            disable: (scene = game.scenes.viewed) => setDashboardEnabled(scene, false),
            openTracker: kind => controller.openTracker(kind),
            openCampaign: () => controller.openTracker("reputation"),
            openHelp: section => DashboardHelpApp.open(section),
            refresh: () => controller.sync()
        }
    };
}
