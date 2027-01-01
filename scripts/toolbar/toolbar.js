const MODULE_ID = "ffg-azecraft-addon";
const GAP = 12;

const EDGE_KEY = "azecraft.toolbarEdge";

const buttons = [];
let element = null;

export function registerToolbarButton(button) {
    buttons.push(button);
    buttons.sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    refreshToolbar();
}

function visibleRect(selector) {
    const node = document.querySelector(selector);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return rect.width || rect.height ? rect : null;
}

function columnEdge() {
    const dashboard = document.getElementById("azecraft-mission-dashboard");
    const left = parseFloat(dashboard?.style.getPropertyValue("--azd-left"));
    const width = parseFloat(dashboard?.style.getPropertyValue("--azd-rail-width"));
    if (Number.isFinite(left) && Number.isFinite(width)) {
        const edge = Math.round(left + width + 12);
        try {
            localStorage.setItem(EDGE_KEY, String(edge));
        } catch {
            // localStorage throws when the browser blocks site data.
        }
        return edge;
    }
    try {
        return Number(localStorage.getItem(EDGE_KEY)) || 0;
    } catch {
        return 0;
    }
}

function position() {
    if (!element) return;
    const controls = visibleRect("#scene-controls");
    const edges = ["#scene-navigation-active", "#scene-navigation-expand", "#scene-navigation"].map(visibleRect).filter(Boolean);
    const edge = columnEdge();
    const left = Math.round(Math.max(controls?.right ?? 0, edge, ...edges.map(rect => rect.right)) + GAP);
    const top = Math.round(controls?.top ?? edges[0]?.top ?? GAP);
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    element.classList.remove("aztb--compact");
    const sidebar = visibleRect("#sidebar");
    if (sidebar && element.getBoundingClientRect().right > sidebar.left - GAP) element.classList.add("aztb--compact");
    placePlayers();
}

function placePlayers() {
    const button = element?.querySelector('[data-aztb="players"]')?.getBoundingClientRect();
    if (!button) return;
    document.body.style.setProperty("--aztb-players-left", `${Math.round(button.left)}px`);
    document.body.style.setProperty("--aztb-players-top", `${Math.round(button.bottom + 6)}px`);
}

export function refreshToolbar() {
    if (!element) return;
    const isGM = game.user?.isGM;
    const esc = foundry.utils.escapeHTML;
    element.innerHTML = buttons
        .filter(button => !button.gmOnly || isGM)
        .map(button => {
            const active = button.isActive?.() ?? false;
            const state = button.state?.() ?? null;
            return `<button type="button" class="aztb-button${active ? " aztb-button--on" : ""}" data-aztb="${button.id}" aria-pressed="${active}"
                data-tooltip="${esc(button.tooltip ?? button.label)}" data-tooltip-direction="DOWN">
                <i class="${button.icon}" inert></i><span>${esc(button.label)}</span>${state ? `<span class="aztb-state aztb-state--${esc(state)}">${esc(state)}</span>` : ""}
            </button>`;
        })
        .join("");
    placePlayers();
}

function mount() {
    element = document.createElement("nav");
    element.id = "azecraft-toolbar";
    element.setAttribute("aria-label", "Azecraft");
    document.body.append(element);
    element.addEventListener("click", event => {
        const id = event.target.closest("[data-aztb]")?.dataset.aztb;
        buttons.find(button => button.id === id)?.onClick();
    });

    refreshToolbar();
    position();
    const observer = new ResizeObserver(() => position());
    for (const selector of ["#scene-navigation", "#scene-controls", "#sidebar"]) {
        const node = document.querySelector(selector);
        if (node) observer.observe(node);
    }
    window.addEventListener("resize", position);
    document.addEventListener("azecraft:layout", () => requestAnimationFrame(position));
    for (const hook of ["collapseSceneNavigation", "renderSceneNavigation", "renderSceneControls"]) Hooks.on(hook, () => requestAnimationFrame(position));
}

function dashboardShown() {
    return !game.settings.get(MODULE_ID, "dashboardHidden");
}

function dashboardOnScene() {
    return Boolean(document.getElementById("azecraft-mission-dashboard"));
}

export function initToolbar() {
    Hooks.once("ready", () => {
        document.body.classList.add("aztb-players-managed");
        mount();
    });

    registerToolbarButton({
        id: "dashboard",
        order: 10,
        label: "Dashboard",
        icon: "fa-solid fa-satellite-dish",
        tooltip: "Show or hide the mission dashboard on this computer",
        isActive: () => dashboardShown() && dashboardOnScene(),
        state: () => (dashboardOnScene() ? (dashboardShown() ? "on" : "off") : "n/a"),
        onClick: async () => {
            if (!dashboardOnScene()) {
                ui.notifications.info("The mission dashboard is turned off for this Scene (GMs can turn it on in the Scene's context menu).");
                return;
            }
            await game.settings.set(MODULE_ID, "dashboardHidden", dashboardShown());
            refreshToolbar();
        }
    });

    registerToolbarButton({
        id: "players",
        order: 20,
        label: "Players",
        icon: "fa-solid fa-users",
        tooltip: "Show or hide the player list",
        isActive: () => document.body.classList.contains("aztb-players-open"),
        state: () => String(game.users?.filter(user => user.active).length ?? ""),
        onClick: () => {
            document.body.classList.toggle("aztb-players-open");
            refreshToolbar();
        }
    });

    Hooks.on("userConnected", refreshToolbar);
    for (const hook of ["azecraftDashboardChanged", "renderMissionDashboardApp", "closeApplicationV2"]) Hooks.on(hook, () => refreshToolbar());
    for (const hook of ["azecraftDashboardChanged", "renderMissionDashboardApp"]) Hooks.on(hook, () => requestAnimationFrame(position));
    Hooks.on("canvasReady", () => setTimeout(refreshToolbar, 500));
}
