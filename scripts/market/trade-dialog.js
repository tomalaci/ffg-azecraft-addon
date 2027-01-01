import { request } from "./gm-relay.js";
import { creditsFor, escape, money, tradersOf } from "./market-accounts.js";

export function fillSelect(select, key, options) {
    if (select.dataset.filledFor === key) return;
    select.dataset.filledFor = key;
    select.innerHTML = options();
}

export async function tradeDialog({ action, done, type, payload = {}, title, icon, width, intro = "", fields, refresh }) {
    const actors = tradersOf(game.user);
    if (!actors.length) {
        ui.notifications.warn(game.user.isGM ? `No player owns a character to ${action} for.` : `You don't own a character to ${action} for.`);
        return null;
    }
    const choice = await foundry.applications.api.DialogV2.wait({
        window: { title, icon },
        classes: ["azmk-trade"],
        position: { width },
        content: `
            ${intro}
            <label>Character <select name="actorId">${actors.map(a => `<option value="${a.id}">${escape(a.name)} (${money(creditsFor(a))} credits)</option>`).join("")}</select></label>
            ${fields}
            <p data-azmk-summary aria-live="polite"></p>`,
        buttons: [
            {
                action, label: action === "buy" ? "Buy" : "Sell", icon, default: true,
                callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
            },
            { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" }
        ],
        render: (event, dialog) => {
            const form = dialog.element.querySelector("form");
            const summary = form.querySelector("[data-azmk-summary]");
            const update = () => {
                const { text, blocked } = refresh(form, game.actors.get(form.elements.actorId.value));
                summary.textContent = text;
                summary.classList.toggle("azmk-trade-problem", blocked);
                form.querySelector(`button[data-action="${action}"]`).disabled = blocked;
            };
            dialog.element.addEventListener("input", update);
            update();
        },
        rejectClose: false
    });
    if (!choice || choice === "cancel") return null;

    try {
        const result = await request(type, { ...choice, ...payload });
        ui.notifications.info(result.text);
        return result;
    } catch (error) {
        ui.notifications.error(`Not ${done}: ${error.message}`);
        return null;
    }
}
