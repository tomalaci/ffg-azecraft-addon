import { MODULE_ID, SETTINGS, pixelToColor } from "./drawing-core.js";

const enabled = () => game.settings.get(MODULE_ID, SETTINGS.eyedropper);
const drawingsActive = () => canvas.ready && ui.controls?.control?.name === "drawings";
const isShift = () => game.keyboard.isModifierActive(foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS.SHIFT);

let picking = null;

/** Foundry's primary render texture holds the map, tiles, tokens and drawings, without lighting or the interface. */
function colorUnderPointer() {
    const { x, y } = canvas.stage.toGlobal(canvas.mousePosition);
    const pixel = canvas.app.renderer.extract.pixels(canvas.primary.renderTexture, new PIXI.Rectangle(x, y, 1, 1));
    const picked = pixelToColor(Array.from(pixel.subarray(0, 4)));
    if (CONFIG.debug.eyedropper) console.log(`%c${picked.color}    `, `background: ${picked.color}`);
    return picked;
}

function showColor(color) {
    const button = document.querySelector('#scene-controls-tools button.tool[aria-pressed="true"]');
    if (!button) return;
    if (isShift()) button.style.background = color;
    else {
        button.style.color = color;
        button.style.border = `2px solid ${color}`;
    }
}

function onPointerMove() {
    showColor(colorUnderPointer().color);
}

function start() {
    const weather = canvas.weather?.weatherEffects;
    const controls = document.getElementById("scene-controls");
    picking = {
        scene: canvas.scene,
        darkness: canvas.environment.darknessLevel,
        weather: weather ? weather.visible : null,
        faded: Boolean(controls?.classList.contains("faded-ui"))
    };
    if (picking.darkness !== 0) canvas.environment.initialize({ environment: { darknessLevel: 0 } });
    if (weather) weather.visible = false;
    controls?.classList.remove("faded-ui");
    canvas.stage.on("pointermove", onPointerMove);
    canvas.stage.on("pointerdown", onPointerMove);
    onPointerMove();
}

async function finish({ pick, live }) {
    const changed = picking;
    picking = null;
    canvas.stage?.off("pointermove", onPointerMove);
    canvas.stage?.off("pointerdown", onPointerMove);
    const picked = pick && live ? colorUnderPointer() : null;
    if (changed.darkness !== 0) {
        // Foundry's initialize() also writes the level into the scene's data, so that has to be put back too.
        if (live) canvas.environment.initialize({ environment: { darknessLevel: changed.darkness } });
        else changed.scene.environment.darknessLevel = changed.darkness;
    }
    const weather = canvas.weather?.weatherEffects;
    if (weather && changed.weather !== null) weather.visible = changed.weather;
    if (changed.faded) document.getElementById("scene-controls")?.classList.add("faded-ui");
    if (!picked) return;

    const fill = isShift();
    const key = foundry.canvas.layers.DrawingsLayer.DEFAULT_CONFIG_SETTING;
    const changes = fill
        ? { fillColor: picked.color, fillAlpha: picked.alpha }
        : { strokeColor: picked.color, strokeAlpha: picked.alpha };
    await game.settings.set("core", key, { ...game.settings.get("core", key), ...changes });
    showColor(picked.color);
}

export function registerEyedropper() {
    const { SHIFT } = foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS;
    game.keybindings.register(MODULE_ID, "preciseDrawingEyedropper", {
        name: "Precise drawing: eyedropper",
        hint: "With the drawing controls open: hold over the map, let go to take that colour as the line colour for new drawings (with Shift: the fill colour).",
        editable: [{ key: "KeyK" }],
        reservedModifiers: [SHIFT],
        onDown: () => {
            if (!enabled() || !drawingsActive()) return false;
            if (!picking) start();
            return true;
        },
        onUp: () => {
            if (!picking) return false;
            finish({ pick: drawingsActive(), live: canvas.ready }).catch(error => {
                console.error(error);
                ui.notifications.error(`Eyedropper: ${error.message}`);
            });
            return true;
        }
    });
    Hooks.on("canvasTearDown", () => {
        if (picking) finish({ pick: false, live: false });
    });
}
