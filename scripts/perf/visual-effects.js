const MODULE_ID = "ffg-azecraft-addon";
const SETTING = "reduceEffects";

function apply() {
    document.body.classList.toggle("azecraft-lite", game.settings.get(MODULE_ID, SETTING));
}

export function initVisualEffects() {
    game.settings.register(MODULE_ID, SETTING, {
        name: "Reduce visual effects",
        hint: "Turn off the dashboard's and sheets' animations, glows and angled corners. Try this if the game feels laggy on this computer.",
        scope: "client",
        config: true,
        type: Boolean,
        default: false,
        onChange: apply
    });
    Hooks.once("ready", apply);
}
