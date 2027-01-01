/**
 * Market › selling: what a character owns for a share of its price. Weapons, armour and gear it carries,
 * attachments bought for them, and vehicles and vehicle parts bought in the Market.
 *
 * Like buying, the active GM's client carries out each sale and checks it again there.
 */

import { registerRelay } from "./gm-relay.js";
import { announce, creditsFor, escape, money, settle, tradersOf, vehiclesOf } from "./market-accounts.js";
import { priceOf } from "./market-core.js";
import { BOUGHT_FLAG, shopOpen } from "./market-listing.js";
import { cleanShare, ownedQuantity, saleTotal } from "./shop-core.js";
import { fillSelect, tradeDialog } from "./trade-dialog.js";

const MODULE_ID = "ffg-azecraft-addon";
const CARRIED = ["weapon", "armour", "gear"];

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
    if (!shopOpen() && !user.isGM) throw new Error("The Market is closed for selling right now.");
    const actor = tradersOf(user).find(a => a.id === actorId);
    if (!actor) throw new Error("You can't sell for that character.");
    const entry = sellables(actor, user).find(e => e.id === entryId);
    if (!entry) throw new Error("That is not there to sell (any more).");

    const quantity = cleanCount(entry, rawQuantity);
    const share = cleanShare(rawShare);
    const total = saleTotal({ ...entry, quantity, share });
    await settle(actor, total, () => entry.remove(quantity));

    const what = `${quantity > 1 ? `${quantity} × ` : ""}${entry.name}`;
    const paid = `for ${money(total)} credits (${Math.round(share * 100)}% of the price), now ${money(creditsFor(actor))}`;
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

/** Ask who sells what, how many and for what share of the price; then sell it. */
export async function openSellDialog() {
    await tradeDialog({
        action: "sell",
        done: "sold",
        type: "marketSell",
        title: "Sell",
        icon: "fa-solid fa-coins",
        width: 460,
        fields: `
            <label>Item <select name="entryId"></select></label>
            <label>Quantity <input type="number" name="quantity" min="1" step="1" value="1"></label>
            <label class="azmk-trade-share">Price <input type="range" name="share" min="0" max="1" step="0.01" value="1"> <output data-azmk-share></output></label>
            <p class="hint">100% undoes a purchase. By the rules, a sale brings 25%, 50% or 75%, depending on the check.</p>`,
        refresh: (form, actor) => {
            const { entryId, quantity, share: shareInput } = form.elements;
            const entries = sellables(actor, game.user);
            fillSelect(entryId, actor.id, () => itemOptions(entries));
            const entry = entries.find(e => e.id === entryId.value);
            // A new choice starts at one, not at the last one's quantity.
            if (quantity.dataset.entry !== entryId.value) {
                quantity.dataset.entry = entryId.value;
                quantity.value = 1;
            }
            quantity.max = entry?.owned ?? 1;
            quantity.disabled = !(entry?.owned > 1);
            const share = cleanShare(shareInput.value);
            form.querySelector("[data-azmk-share]").textContent = `${Math.round(share * 100)}%`;
            if (!entry) return { text: "This character has nothing with a price to sell.", blocked: true };

            const count = cleanCount(entry, quantity.value);
            const total = saleTotal({ ...entry, quantity: count, share });
            const extras = entry.extras && count === entry.owned ? " Includes the parts bought for it." : "";
            return { text: `You get ${money(total)} credits; ${money(creditsFor(actor) + total)} after the sale.${extras}`, blocked: false };
        }
    });
}

export function initSelling() {
    registerRelay("marketSell", sell);
}
