/**
 * Market › selling: what a character owns for a share of its price. Weapons, armour and gear it carries,
 * attachments bought for them, and vehicles and vehicle parts bought in the Market.
 *
 * Like buying, the active GM's client carries out each sale and checks it again there.
 */

import { ask, queueGM, registerRelay, runsLocally } from "./gm-relay.js";
import { marketEntry } from "./market-core.js";
import { BOUGHT_FLAG, announce, buyers, creditsFor, escape, money, payTo, shopOpen, vehiclesOf } from "./market-shop.js";
import { cleanShare, ownedQuantity, saleTotal } from "./shop-core.js";

const { DialogV2 } = foundry.applications.api;
const MODULE_ID = "ffg-azecraft-addon";
const CARRIED = ["weapon", "armour", "gear"];
const CLOSED = "The Market is closed for selling right now.";

const priceOf = ({ type, system }) => marketEntry({ type, system }).price;
const isBought = data => Boolean(data.flags?.[MODULE_ID]?.[BOUGHT_FLAG]);
const sumPrices = parts => parts.reduce((sum, part) => sum + priceOf(part), 0);

/** Take an attachment off an item with the effects it brought, as the system's item sheet does. */
async function removeAttachment(item, attachmentId) {
    const attachments = item.toObject().system.itemattachment;
    const removed = attachments.find(a => a._id === attachmentId);
    const names = new Set([removed, ...(removed.system.itemmodifier ?? [])].flatMap(part => Object.keys(part.system.attributes ?? {})));
    const effects = item.effects.filter(effect => names.has(effect.name)).map(effect => effect.id);
    if (effects.length) await item.deleteEmbeddedDocuments("ActiveEffect", effects);
    await item.update({ system: { itemattachment: attachments.filter(a => a !== removed) } });
}

/** Delete a vehicle and its tokens, which would stay on the scenes without it. */
async function removeVehicle(vehicle) {
    for (const scene of game.scenes) {
        const tokens = scene.tokens.filter(token => token.actorId === vehicle.id).map(token => token.id);
        if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens);
    }
    await vehicle.delete();
}

/**
 * What a user can sell for a character: [{ id, group, name, price, extras, owned, remove(quantity) }].
 * `extras` is the price of the parts bought for it, which go with it.
 */
function sellables(actor, user) {
    const list = [];
    const add = entry => list.push({ extras: 0, owned: 1, ...entry });
    for (const item of actor.items.filter(i => CARRIED.includes(i.type))) {
        const fitted = (item.system.itemattachment ?? []).filter(isBought);
        const owned = ownedQuantity(item.system);
        add({
            id: item.id, group: "Carried", name: item.name, price: priceOf(item), extras: sumPrices(fitted), owned,
            remove: quantity => quantity < owned ? item.update({ "system.quantity.value": owned - quantity }) : item.delete()
        });
        for (const attachment of fitted) {
            add({
                id: `${item.id}.${attachment._id}`, group: "Attachments", name: `${attachment.name} (on ${item.name})`,
                price: priceOf(attachment), remove: () => removeAttachment(item, attachment._id)
            });
        }
    }
    for (const vehicle of vehiclesOf(actor).filter(v => v.testUserPermission(user, "OWNER"))) {
        const parts = vehicle.items.filter(isBought);
        if (isBought(vehicle)) {
            add({ id: vehicle.id, group: "Vehicles", name: vehicle.name, price: priceOf(vehicle), extras: sumPrices(parts), remove: () => removeVehicle(vehicle) });
        }
        for (const part of parts) {
            add({ id: `${vehicle.id}.${part.id}`, group: "Vehicle parts", name: `${part.name} (on ${vehicle.name})`, price: priceOf(part), remove: () => part.delete() });
        }
    }
    return list.filter(entry => entry.price > 0 && entry.owned > 0).sort((a, b) => a.name.localeCompare(b.name));
}

const cleanCount = (entry, raw) => Math.min(entry.owned, Math.max(1, Math.trunc(Number(raw)) || 1));

/** Carry out a sale for `user` (GM side); nothing in the request is trusted. Returns the text for the seller. */
async function sell({ actorId, entryId, quantity: rawQuantity, share: rawShare }, user) {
    if (!shopOpen() && !user.isGM) throw new Error(CLOSED);
    const actor = buyers(user).find(a => a.id === actorId);
    if (!actor) throw new Error("You can't sell for that character.");
    const entry = sellables(actor, user).find(e => e.id === entryId);
    if (!entry) throw new Error("That is not there to sell (any more).");

    const quantity = cleanCount(entry, rawQuantity);
    const share = cleanShare(rawShare);
    const total = saleTotal({ ...entry, quantity, share });
    await entry.remove(quantity);
    const credits = creditsFor(actor) + total;
    if (total) await payTo(actor, credits);

    const what = `${quantity > 1 ? `${quantity} × ` : ""}${entry.name}`;
    const paid = `for ${money(total)} credits (${Math.round(share * 100)}% of the price), now ${money(credits)}`;
    await announce(actor, `<strong>${escape(actor.name)}</strong> sold <strong>${escape(what)}</strong> ${paid}.`);
    return { text: `${actor.name} sold ${what} ${paid}.` };
}

/* -------------------------------------------- */
/*  Dialog                                      */
/* -------------------------------------------- */

function itemOptions(entries) {
    return Object.entries(Object.groupBy(entries, entry => entry.group)).map(([group, list]) => `<optgroup label="${group}">${list
        .map(e => `<option value="${escape(e.id)}">${escape(e.name)}${e.owned > 1 ? ` × ${e.owned}` : ""}: ${money(e.price)} credits</option>`)
        .join("")}</optgroup>`).join("");
}

/** Fill in the items, the limits and the total for what the form says now. */
function refreshDialog(dialog) {
    const form = dialog.element.querySelector("form");
    const { actorId, entryId, quantity, share } = form.elements;
    const actor = game.actors.get(actorId.value);
    const entries = sellables(actor, game.user);
    if (entryId.dataset.actor !== actor.id) {
        entryId.dataset.actor = actor.id;
        entryId.innerHTML = itemOptions(entries);
    }
    const entry = entries.find(e => e.id === entryId.value);
    // A new choice starts at one, not at the last one's quantity.
    if (quantity.dataset.entry !== entryId.value) {
        quantity.dataset.entry = entryId.value;
        quantity.value = 1;
    }
    quantity.max = entry?.owned ?? 1;
    quantity.disabled = !(entry?.owned > 1);
    const part = cleanShare(share.value);
    form.querySelector("[data-azmk-share]").textContent = `${Math.round(part * 100)}%`;

    const summary = form.querySelector("[data-azmk-summary]");
    summary.classList.toggle("azmk-buy-problem", !entry);
    form.querySelector('button[data-action="sell"]').disabled = !entry;
    if (!entry) {
        summary.textContent = "This character has nothing with a price to sell.";
        return;
    }
    const count = cleanCount(entry, quantity.value);
    const total = saleTotal({ ...entry, quantity: count, share: part });
    const extras = entry.extras && count === entry.owned ? " Includes the parts bought for it." : "";
    summary.textContent = `You get ${money(total)} credits; ${money(creditsFor(actor) + total)} after the sale.${extras}`;
}

/** Ask who sells what, how many and for what share of the price; then sell it. */
export async function openSellDialog() {
    const actors = buyers(game.user);
    if (!actors.length) {
        ui.notifications.warn(game.user.isGM ? "No player owns a character to sell for." : "You don't own a character to sell for.");
        return;
    }
    const choice = await DialogV2.wait({
        window: { title: "Sell", icon: "fa-solid fa-coins" },
        classes: ["azmk-buy"],
        position: { width: 460 },
        content: `
            <label>Character <select name="actorId">${actors.map(a => `<option value="${a.id}">${escape(a.name)} (${money(creditsFor(a))} credits)</option>`).join("")}</select></label>
            <label>Item <select name="entryId"></select></label>
            <label>Quantity <input type="number" name="quantity" min="1" step="1" value="1"></label>
            <label class="azmk-sell-share">Price <input type="range" name="share" min="0" max="1" step="0.01" value="1"> <output data-azmk-share></output></label>
            <p class="hint">100% undoes a purchase. By the rules, a sale brings 25%, 50% or 75%, depending on the check.</p>
            <p data-azmk-summary aria-live="polite"></p>`,
        buttons: [
            {
                action: "sell", label: "Sell", icon: "fa-solid fa-coins", default: true,
                callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
            },
            { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" }
        ],
        render: (event, dialog) => {
            const refresh = () => refreshDialog(dialog);
            dialog.element.addEventListener("input", refresh);
            refresh();
        },
        rejectClose: false
    });
    if (!choice || choice === "cancel") return;

    const { actorId, entryId, quantity, share } = choice;
    const request = { actorId, entryId, quantity, share };
    try {
        const result = runsLocally() ? await queueGM(() => sell(request, game.user)) : await ask("marketSell", request);
        ui.notifications.info(result.text);
    } catch (error) {
        ui.notifications.error(`Not sold: ${error.message}`);
    }
}

export function initSelling() {
    registerRelay("marketSell", (message, user) => queueGM(() => sell(message, user)));
}
