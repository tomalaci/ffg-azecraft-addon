/**
 * Market › buying: a character's credits for a copy of a Market entry. Gear, weapons and armour go to
 * the character, attachments onto one of its items, vehicle weapons and attachments onto a vehicle the
 * character's player owns, and a vehicle becomes a new Actor that player owns.
 *
 * The active GM's client does the buying (players may not create Actors), one purchase at a time, and
 * checks everything again there: price, credits, hard points, ownership, hidden entries.
 */

import { ask, queueGM, registerRelay, runsLocally } from "./gm-relay.js";
import { completeItemData } from "./item-data.js";
import { MARKET_TYPES, marketEntry } from "./market-core.js";
import { MAX_QUANTITY, allowsQuantity, attachmentTargets, cleanQuantity, creditsOf, deliveryOf, freeVehicleHardpoints, purchaseProblem } from "./shop-core.js";

const { DialogV2 } = foundry.applications.api;
const MODULE_ID = "ffg-azecraft-addon";
export const OPEN_SETTING = "marketOpen";
/**
 * On what was bought as something of its own or fitted onto something: { character }. The Market does not
 * list bought vehicles, and only bought parts and vehicles can be sold (market-sell.js): what came with
 * an item is in its price already.
 */
export const BOUGHT_FLAG = "marketBought";
const FOLDER_FLAG = "marketBoughtFolder";
/** The system's item helpers (served by Foundry; not resolvable at lint time). */
const SYSTEM_ITEM_HELPERS = "/systems/starwarsffg/modules/helpers/item-helpers.js";

export const escape = text => foundry.utils.escapeHTML(String(text ?? ""));
export const money = n => n.toLocaleString("en-US");

export function shopOpen() {
    return game.settings.get(MODULE_ID, OPEN_SETTING);
}

/** The players (not GMs) who own a character by name. */
function playersOf(actor) {
    return game.users.filter(user => !user.isGM && (actor.ownership[user.id] ?? 0) >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
}

/** Characters a user can buy and sell for: their own; for a GM, every player's. */
export function buyers(user) {
    return game.actors
        .filter(actor => actor.type === "character" && (user.isGM ? playersOf(actor).length > 0 : actor.testUserPermission(user, "OWNER")))
        .sort((a, b) => (b === user.character) - (a === user.character) || a.name.localeCompare(b.name));
}

export const creditsFor = actor => creditsOf(actor._source.system.stats?.credits?.value);

export const payTo = (actor, credits) => actor.update({ "system.stats.credits.value": credits });

/** The vehicles a character's players own. */
export function vehiclesOf(actor) {
    const owners = playersOf(actor);
    return game.actors.filter(vehicle => vehicle.type === "vehicle" && owners.some(user => vehicle.testUserPermission(user, "OWNER")));
}

/** Tell the GMs and the character's players about a purchase or sale. */
export function announce(actor, html) {
    return ChatMessage.implementation.create({
        speaker: { alias: "Market" },
        content: `<p>${html}</p>`,
        whisper: [...new Set([...ChatMessage.getWhisperRecipients("GM"), ...playersOf(actor)].map(u => u.id))]
    });
}

/** Where an entry can go for a character, as [{ id, name, free }]; null when there is nothing to choose. */
function targetsFor(doc, actor) {
    const delivery = deliveryOf(doc.type);
    if (delivery === "item") return attachmentTargets(doc.system, actor.items.contents);
    if (delivery !== "vehicle") return null;
    const needed = doc.type === "shipattachment" ? Number(doc.system.hardpoints?.value) || 0 : 0;
    return vehiclesOf(actor)
        .map(vehicle => ({ id: vehicle.id, name: vehicle.name, free: freeVehicleHardpoints(vehicle._source.system, vehicle.items.contents) }))
        .filter(target => target.free >= needed)
        .sort((a, b) => a.name.localeCompare(b.name));
}

/* -------------------------------------------- */
/*  Delivery (GM side)                          */
/* -------------------------------------------- */

/** A Market entry's data for a new, separate document. */
function copyOf(doc) {
    const data = doc.toObject();
    for (const key of ["_id", "folder", "sort", "ownership"]) delete data[key];
    // The book import's mark would let its Undo delete the copy.
    if (data.flags?.[MODULE_ID]) delete data.flags[MODULE_ID].bookImport;
    return data;
}

/** The same, marked as bought by a character. */
function boughtCopy(doc, actor) {
    return foundry.utils.mergeObject(copyOf(doc), { flags: { [MODULE_ID]: { [BOUGHT_FLAG]: { character: actor.id } } } });
}

async function giveItem(doc, actor, quantity) {
    // More of the same gear adds to the stack.
    const carried = doc.type === "gear" && actor.items.find(item => item.type === "gear" && item.name.toLowerCase() === doc.name.toLowerCase());
    if (carried) {
        await carried.update({ "system.quantity.value": (Number(carried.system.quantity?.value) || 0) + quantity });
        return;
    }
    const data = completeItemData(copyOf(doc));
    data.system.quantity = { ...data.system.quantity, value: quantity };
    // Not equipped yet, so its bonuses are off; the system turns them on when it is.
    if (["weapon", "armour"].includes(doc.type)) {
        if (data.system.equippable) data.system.equippable.equipped = false;
        for (const effect of data.effects) effect.disabled = true;
    }
    await actor.createEmbeddedDocuments("Item", [data]);
}

/** Fit an attachment onto an item, as the system's item sheet does for one dropped there. */
async function fitAttachment(doc, item) {
    const { default: ItemHelpers } = await import(SYSTEM_ITEM_HELPERS);
    let attachment = { ...boughtCopy(doc, item.actor), _id: foundry.utils.randomID() };
    for (const modifier of attachment.system.itemmodifier ?? []) modifier.system.active = true;
    attachment = await ItemHelpers.uniqueAttrs(attachment, item);
    await item.update({ system: { itemattachment: [...(item.toObject().system.itemattachment ?? []), attachment] } });
    const effects = attachment.effects.map(({ _id, ...effect }) => effect);
    if (effects.length) await ItemHelpers.syncAEStatus(item, await item.createEmbeddedDocuments("ActiveEffect", effects));
}

async function giveVehicle(doc, actor) {
    const flagged = folder => folder.type === "Actor" && folder.getFlag(MODULE_ID, FOLDER_FLAG);
    const folder = game.folders.find(flagged)
        ?? await Folder.implementation.create({ name: "Bought vehicles", type: "Actor", sorting: "a", flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } } });
    const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const data = boughtCopy(doc, actor);
    data.folder = folder.id;
    data.ownership = { default: OBSERVER, ...Object.fromEntries(playersOf(actor).map(user => [user.id, OWNER])) };
    data.prototypeToken = { ...data.prototypeToken, actorLink: true };
    return Actor.implementation.create(data);
}

/** Carry out a purchase for `user` (GM side); nothing in the request is trusted. Returns the text for the buyer. */
async function purchase({ uuid, actorId, quantity: rawQuantity, targetId, free: rawFree }, user, isForSale) {
    const doc = await fromUuid(String(uuid ?? ""));
    if (!doc || !isForSale(doc, user)) throw new Error("That is not for sale.");
    const actor = buyers(user).find(a => a.id === actorId);
    if (!actor) throw new Error("You can't buy for that character.");

    const quantity = cleanQuantity(doc.type, rawQuantity);
    const { price } = marketEntry({ type: doc.type, system: doc.system });
    const free = Boolean(rawFree) && user.isGM;
    const credits = creditsFor(actor);
    const problem = purchaseProblem({ price, quantity, credits, open: shopOpen(), isGM: user.isGM, free });
    if (problem) throw new Error(problem);

    const target = targetsFor(doc, actor)?.find(t => t.id === targetId);
    const delivery = deliveryOf(doc.type);
    if (["item", "vehicle"].includes(delivery) && !target) throw new Error("It doesn't fit there (any more).");

    // Paid first and refunded if the delivery fails, so an error never leaves a free item behind.
    const cost = free ? 0 : price * quantity;
    if (cost) await payTo(actor, credits - cost);
    let vehicle = null;
    try {
        if (delivery === "item") await fitAttachment(doc, actor.items.get(target.id));
        else if (delivery === "vehicle") await game.actors.get(target.id).createEmbeddedDocuments("Item", [boughtCopy(doc, actor)]);
        else if (delivery === "actor") vehicle = await giveVehicle(doc, actor);
        else await giveItem(doc, actor, quantity);
    } catch (error) {
        if (cost) await payTo(actor, creditsFor(actor) + cost);
        throw error;
    }

    const what = `${quantity > 1 ? `${quantity} × ` : ""}${doc.name}${target ? ` (on ${target.name})` : ""}`;
    const paid = free ? "for free" : `for ${money(cost)} credits, ${money(credits - cost)} left`;
    await announce(actor, `<strong>${escape(actor.name)}</strong> got <strong>${escape(what)}</strong> ${paid}.`);
    return { text: `${actor.name} got ${what} ${paid}.`, vehicle: vehicle?.uuid ?? null };
}

/* -------------------------------------------- */
/*  Dialog                                      */
/* -------------------------------------------- */

const TARGET_LABELS = { item: "Fit onto", vehicle: "Vehicle" };
const NO_TARGET = {
    item: "This character has nothing it fits onto with enough free hard points.",
    vehicle: "This character's player owns no vehicle with room for it. A GM can give them ownership of one."
};

/** Fill in the targets, the total and whether the purchase can go through, for what the form says now. */
function refreshDialog(dialog, doc, price) {
    const form = dialog.element.querySelector("form");
    const { actorId, quantity, targetId, free } = form.elements;
    const actor = game.actors.get(actorId.value);
    const targets = targetsFor(doc, actor);
    if (targetId && targetId.dataset.actor !== actor.id) {
        targetId.dataset.actor = actor.id;
        targetId.innerHTML = targets.map(t => `<option value="${escape(t.id)}">${escape(t.name)}${doc.type === "shipweapon" ? "" : ` (${t.free} HP free)`}</option>`).join("");
    }
    const count = cleanQuantity(doc.type, quantity?.value);
    const credits = creditsFor(actor);
    const given = Boolean(free?.checked);
    const problem = purchaseProblem({ price, quantity: count, credits, open: shopOpen(), isGM: game.user.isGM, free: given })
        || (targets && !targets.length ? NO_TARGET[deliveryOf(doc.type)] : "");
    const total = given ? 0 : price * count;
    const summary = form.querySelector("[data-azmk-summary]");
    summary.textContent = problem || `Total ${money(total)} credits; ${money(credits - total)} left.`;
    summary.classList.toggle("azmk-buy-problem", Boolean(problem));
    form.querySelector('button[data-action="buy"]').disabled = Boolean(problem);
}

/** Ask who buys, how many and where it goes; then buy it. */
export async function openBuyDialog(doc, isForSale) {
    const actors = buyers(game.user);
    if (!actors.length) {
        ui.notifications.warn(game.user.isGM ? "No player owns a character to buy for." : "You don't own a character to buy for.");
        return;
    }
    const { price, rarity, restricted } = marketEntry({ type: doc.type, system: doc.system });
    const targetLabel = TARGET_LABELS[deliveryOf(doc.type)];
    const choice = await DialogV2.wait({
        window: { title: `Buy: ${doc.name}`, icon: "fa-solid fa-cart-shopping" },
        classes: ["azmk-buy"],
        position: { width: 420 },
        content: `
            <p><strong>${escape(doc.name)}</strong> · ${escape(MARKET_TYPES[doc.type].label)} · ${money(price)} credits · rarity ${rarity}</p>
            ${restricted ? '<p class="azmk-buy-restricted"><i class="fa-solid fa-triangle-exclamation" inert></i> Restricted: illegal to own in most places. Check with the GM first.</p>' : ""}
            <label>Character <select name="actorId">${actors.map(a => `<option value="${a.id}">${escape(a.name)} (${money(creditsFor(a))} credits)</option>`).join("")}</select></label>
            ${allowsQuantity(doc.type) ? `<label>Quantity <input type="number" name="quantity" min="1" max="${MAX_QUANTITY}" step="1" value="1"></label>` : ""}
            ${targetLabel ? `<label>${targetLabel} <select name="targetId"></select></label>` : ""}
            ${game.user.isGM ? '<label class="azmk-buy-free"><input type="checkbox" name="free"> Give it for free</label>' : ""}
            <p data-azmk-summary aria-live="polite"></p>`,
        buttons: [
            {
                action: "buy", label: "Buy", icon: "fa-solid fa-cart-shopping", default: true,
                callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
            },
            { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" }
        ],
        render: (event, dialog) => {
            const refresh = () => refreshDialog(dialog, doc, price);
            dialog.element.addEventListener("input", refresh);
            refresh();
        },
        rejectClose: false
    });
    if (!choice || choice === "cancel") return;

    const request = { uuid: doc.uuid, actorId: choice.actorId, quantity: choice.quantity, targetId: choice.targetId, free: choice.free };
    try {
        const result = runsLocally() ? await queueGM(() => purchase(request, game.user, isForSale)) : await ask("marketBuy", request);
        ui.notifications.info(result.text);
        if (result.vehicle) (await fromUuid(result.vehicle))?.sheet?.render(true);
    } catch (error) {
        ui.notifications.error(`Not bought: ${error.message}`);
    }
}

/** `isForSale(doc, user)`: whether the Market lists a document for a user. */
export function initShop({ isForSale, onChange }) {
    game.settings.register(MODULE_ID, OPEN_SETTING, {
        name: "Market: players can buy and sell",
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        onChange
    });
    registerRelay("marketBuy", (message, user) => queueGM(() => purchase(message, user, isForSale)));
}
