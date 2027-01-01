import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";

import { MODULE_ID, USERS, stubFoundry } from "./foundry-stub.js";

const carried = quantity => ({ id: "cryo", name: "Cryo Ammo", type: "gear", system: { quantity: { value: quantity } } });

async function applyCryo({ quantity = 1, whileOpen = async () => {} } = {}) {
    const world = stubFoundry({ as: USERS.player, actors: [{ id: "a", type: "character", items: [{ id: "gun", name: "Gun", type: "weapon" }, carried(quantity)] }] });
    const { document } = parseHTML('<section><li class="item" data-item-id="gun"><div class="item-name"></div></li></section>');
    globalThis.document = document;
    const { initAmmo } = await import("../scripts/ammo/ammo.js");
    if (!applyCryo.ready) initAmmo();
    applyCryo.ready = true;

    const actor = game.actors.get("a");
    actor.isOwner = true;
    const weapon = actor.items.get("gun");
    weapon.sheet = { getData: async () => ({}) };
    foundry.applications.api.DialogV2.prompt = async () => {
        await whileOpen(actor);
        return "cryo";
    };
    await world.fire("renderActorSheet", { actor }, [document.querySelector("section")]);
    document.querySelector("[data-azam=apply]").click();
    await world.settled();
    return { world, actor, loaded: weapon.getFlag(MODULE_ID, "ammo")?.type };
}

test("applying ammo loads the weapon and uses up one", async () => {
    const { actor, loaded } = await applyCryo({ quantity: 2 });
    assert.equal(loaded, "cryo");
    assert.equal(actor.items.get("cryo").system.quantity.value, 1);
});

test("ammo used up while the dialog was open can't be applied", async () => {
    const { world, loaded } = await applyCryo({ whileOpen: actor => actor.items.get("cryo").delete() });
    assert.equal(loaded, undefined);
    assert.match(world.warnings[0], /No Cryo Ammo left/);
});

test("the count is read again after the dialog, so two dialogs use up two", async () => {
    const { actor } = await applyCryo({ quantity: 3, whileOpen: actor => actor.items.get("cryo").update({ "system.quantity.value": 2 }) });
    assert.equal(actor.items.get("cryo").system.quantity.value, 1);
});
