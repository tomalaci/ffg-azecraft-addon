import { registerRelay } from "./gm-relay.js";
import { completeItemData } from "./item-data.js";
import { announce, creditsFor, escape, money, playersOf, settle, tradersOf, vehiclesOf } from "./market-accounts.js";
import { MARKET_TYPES, marketEntry, priceOf, usesHardpoints } from "./market-core.js";
import { BOUGHT_FLAG, isForSale, shopOpen } from "./market-listing.js";
import { MAX_QUANTITY, allowsQuantity, attachmentTargets, cleanQuantity, deliveryOf, freeVehicleHardpoints, ownedQuantity, purchaseProblem } from "./shop-core.js";
import { fillSelect, tradeDialog } from "./trade-dialog.js";

const MODULE_ID = "ffg-azecraft-addon";
const FOLDER_FLAG = "marketBoughtFolder";
const SYSTEM_ITEM_HELPERS = "/systems/starwarsffg/modules/helpers/item-helpers.js";

function copyOf(doc) {
    const data = doc.toObject();
    for (const key of ["_id", "folder", "sort", "ownership"]) delete data[key];
    // The GMs' import macros (not in this repository) set this mark, and their Undo deletes what has it.
    if (data.flags?.[MODULE_ID]) delete data.flags[MODULE_ID].bookImport;
    return data;
}

function boughtCopy(doc, actor) {
    return foundry.utils.mergeObject(copyOf(doc), { flags: { [MODULE_ID]: { [BOUGHT_FLAG]: { character: actor.id } } } });
}

async function giveItem(doc, actor, { quantity }) {
    const carried = doc.type === "gear" && actor.items.find(item => item.type === "gear" && item.name.toLowerCase() === doc.name.toLowerCase());
    if (carried) {
        await carried.update({ "system.quantity.value": ownedQuantity(carried.system) + quantity });
        return;
    }
    const data = completeItemData(copyOf(doc));
    data.system.quantity = { ...data.system.quantity, value: quantity };
    // The system enables an item's effects when it is equipped.
    if (["weapon", "armour"].includes(doc.type)) {
        if (data.system.equippable) data.system.equippable.equipped = false;
        for (const effect of data.effects) effect.disabled = true;
    }
    await actor.createEmbeddedDocuments("Item", [data]);
}

// The system fits attachments only when one is dropped on the sheet; these are the same steps.
async function fitAttachment(doc, actor, { targetId }) {
    const item = actor.items.get(targetId);
    const { default: ItemHelpers } = await import(SYSTEM_ITEM_HELPERS);
    let attachment = { ...boughtCopy(doc, actor), _id: foundry.utils.randomID() };
    for (const modifier of attachment.system.itemmodifier ?? []) modifier.system.active = true;
    attachment = await ItemHelpers.uniqueAttrs(attachment, item);
    await item.update({ system: { itemattachment: [...(item.toObject().system.itemattachment ?? []), attachment] } });
    const effects = attachment.effects.map(({ _id, ...effect }) => effect);
    if (effects.length) await ItemHelpers.syncAEStatus(item, await item.createEmbeddedDocuments("ActiveEffect", effects));
}

async function mountOnVehicle(doc, actor, { targetId }) {
    await game.actors.get(targetId).createEmbeddedDocuments("Item", [boughtCopy(doc, actor)]);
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

function vehicleTargets(doc, actor) {
    const needed = usesHardpoints(doc.type) ? Number(doc.system.hardpoints?.value) || 0 : 0;
    return vehiclesOf(actor)
        .map(vehicle => ({ id: vehicle.id, name: vehicle.name, free: freeVehicleHardpoints(vehicle._source.system, vehicle.items.contents) }))
        .filter(target => target.free >= needed)
        .sort((a, b) => a.name.localeCompare(b.name));
}

const DELIVERIES = {
    character: { deliver: giveItem },
    item: {
        label: "Fit onto",
        none: "This character has nothing it fits onto with enough free hard points.",
        targets: (doc, actor) => attachmentTargets(doc.system, actor.items.contents),
        deliver: fitAttachment
    },
    vehicle: {
        label: "Vehicle",
        none: "This character's player owns no vehicle with room for it. A GM can give them ownership of one.",
        targets: vehicleTargets,
        deliver: mountOnVehicle
    },
    actor: { deliver: giveVehicle }
};

// Runs on the GM's client for a player: nothing in the request is trusted.
async function purchase({ uuid, actorId, quantity: rawQuantity, targetId, free: rawFree }, user) {
    const doc = await fromUuid(String(uuid ?? ""));
    if (!doc || !isForSale(doc, user)) throw new Error("That is not for sale.");
    const actor = tradersOf(user).find(a => a.id === actorId);
    if (!actor) throw new Error("You can't buy for that character.");

    const quantity = cleanQuantity(doc.type, rawQuantity);
    const price = priceOf(doc);
    const free = Boolean(rawFree) && user.isGM;
    const problem = purchaseProblem({ price, quantity, credits: creditsFor(actor), open: shopOpen(), isGM: user.isGM, free });
    if (problem) throw new Error(problem);

    const delivery = DELIVERIES[deliveryOf(doc.type)];
    const target = delivery.targets?.(doc, actor).find(t => t.id === targetId);
    if (delivery.targets && !target) throw new Error("It doesn't fit there (any more).");

    const cost = free ? 0 : price * quantity;
    const vehicle = await settle(actor, -cost, () => delivery.deliver(doc, actor, { quantity, targetId }));

    const what = `${quantity > 1 ? `${quantity} × ` : ""}${doc.name}${target ? ` (on ${target.name})` : ""}`;
    const paid = free ? "for free" : `for ${money(cost)} credits, ${money(creditsFor(actor))} left`;
    await announce(actor, `<strong>${escape(actor.name)}</strong> got <strong>${escape(what)}</strong> ${paid}.`);
    return { text: `${actor.name} got ${what} ${paid}.`, vehicle: vehicle?.uuid ?? null };
}

export async function openBuyDialog(doc) {
    const { price, rarity, restricted } = marketEntry({ type: doc.type, system: doc.system });
    const delivery = DELIVERIES[deliveryOf(doc.type)];
    const room = target => usesHardpoints(doc.type) ? ` (${target.free} HP free)` : "";

    const result = await tradeDialog({
        action: "buy",
        done: "bought",
        type: "marketBuy",
        payload: { uuid: doc.uuid },
        title: `Buy: ${doc.name}`,
        icon: "fa-solid fa-cart-shopping",
        width: 420,
        intro: `
            <p><strong>${escape(doc.name)}</strong> · ${escape(MARKET_TYPES[doc.type].label)} · ${money(price)} credits · rarity ${rarity}</p>
            ${restricted ? '<p class="azmk-trade-restricted"><i class="fa-solid fa-triangle-exclamation" inert></i> Restricted: illegal to own in most places. Check with the GM first.</p>' : ""}`,
        fields: `
            ${allowsQuantity(doc.type) ? `<label>Quantity <input type="number" name="quantity" min="1" max="${MAX_QUANTITY}" step="1" value="1"></label>` : ""}
            ${delivery.targets ? `<label>${delivery.label} <select name="targetId"></select></label>` : ""}
            ${game.user.isGM ? '<label class="azmk-trade-free"><input type="checkbox" name="free"> Give it for free</label>' : ""}`,
        refresh: (form, actor) => {
            const { quantity, targetId, free } = form.elements;
            const targets = delivery.targets?.(doc, actor);
            if (targets) fillSelect(targetId, actor.id, () => targets.map(t => `<option value="${escape(t.id)}">${escape(t.name)}${room(t)}</option>`).join(""));
            const count = cleanQuantity(doc.type, quantity?.value);
            const credits = creditsFor(actor);
            const given = Boolean(free?.checked);
            const problem = purchaseProblem({ price, quantity: count, credits, open: shopOpen(), isGM: game.user.isGM, free: given })
                || (targets?.length === 0 ? delivery.none : "");
            const total = given ? 0 : price * count;
            return { text: problem || `Total ${money(total)} credits; ${money(credits - total)} left.`, blocked: Boolean(problem) };
        }
    });
    if (result?.vehicle) (await fromUuid(result.vehicle))?.sheet?.render(true);
}

export function initBuying() {
    registerRelay("marketBuy", purchase);
}
