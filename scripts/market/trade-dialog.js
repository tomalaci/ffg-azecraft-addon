/**
 * Market: the dialog to buy or sell something for a character. Buying and selling give it their own
 * fields and what the form adds up to; it asks, sends the request to the GM's client and reports back.
 */

import { request } from "./gm-relay.js";
import { creditsFor, escape, money, tradersOf } from "./market-accounts.js";

/** Fill a select again only when what it depends on (`key`) changed, so the user's choice stays. */
export function fillSelect(select, key, options) {
    if (select.dataset.filledFor === key) return;
    select.dataset.filledFor = key;
    select.innerHTML = options();
}

/**
 * @param {object} trade
 * @param {"buy"|"sell"} trade.action     Names the button; `done` is its past tense, for the error.
 * @param {string} trade.type             The relay request that carries it out; it returns { text, … }.
 * @param {object} [trade.payload]        Sent along with the form's values.
 * @param {string} [trade.intro]          HTML above the character list.
 * @param {string} trade.fields           HTML below it.
 * @param {(form: HTMLFormElement, actor: Actor) => { text: string, blocked: boolean }} trade.refresh
 *   Updates the fields for what the form says now; returns the summary, and whether it can't go through.
 * @returns {Promise<object|null>} The request's result; null when cancelled or failed (the user is told).
 */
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
