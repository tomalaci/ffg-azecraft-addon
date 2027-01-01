import { test } from "node:test";
import assert from "node:assert/strict";

import { MODULE_ID, stubFoundry } from "./foundry-stub.js";

const world = stubFoundry({
    settings: { healthEstimateNpcsDie: true, healthEstimateDeadStatus: true },
    actors: [{ id: "npc", name: "NPC", type: "rival", system: { stats: { wounds: { value: 11, max: 10 } } } }]
});
globalThis.canvas = { ready: false };
game.keybindings = { register() {} };
CONST.KEYBINDING_PRECEDENCE = {};
const { initHealthEstimate } = await import("../scripts/health-estimate/health-estimate.js");
initHealthEstimate();

test("one change reported by both the actor and its token marks it dead once", async () => {
    const actor = game.actors.get("npc");
    const toggles = [];
    actor.getActiveTokens = () => [];
    actor.toggleStatusEffect = async (status, { active }) => {
        toggles.push([status, active]);
        await world.settled();
        actor.statuses.add(status);
    };
    actor.setFlag = async (scope, key, value) => actor.update({ flags: { [scope]: { [key]: value } } });

    world.fire("updateActor", actor, { system: { stats: { wounds: { value: 11 } } } });
    world.fire("updateToken", { actor }, { delta: { system: { stats: { wounds: { value: 11 } } } } });
    await world.settled();
    await world.settled();
    assert.deepEqual(toggles, [["dead", true]]);
    assert.equal(actor.getFlag(MODULE_ID, "healthEstimateAutoDead"), true);
});
