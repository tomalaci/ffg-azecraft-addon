import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { MODULE_ID, USERS, stubFoundry } from "./foundry-stub.js";

const quick = flag => ({ flags: { [MODULE_ID]: { quickEffect: flag } } });
const effects = [
    { id: "boost", name: "Boost", ...quick({ group: "g1" }) },
    { id: "ofSquad", name: "Squad condition", ...quick({ condition: "c1" }) },
    { id: "purchase", name: "Bought with XP" }
];

function freshWorld() {
    const world = stubFoundry({
        settings: {
            squads: { squads: [{ id: "s1", name: "One", party: [{ id: "p1", actorUuid: "Actor.member" }] }] },
            squadConditions: []
        },
        actors: [{ id: "member", name: "Member", type: "character", effects }, { id: "npc", name: "NPC", type: "nemesis", effects }]
    });
    CONFIG.statusEffects = [{ id: "prone" }];
    return world;
}

let world = freshWorld();
const { initQuickEffects, runConditionOp } = await import("../scripts/effects/quick-effects.js");
initQuickEffects();
await world.fire("ready");
beforeEach(() => { world = freshWorld(); });

const send = async message => {
    world.receive(message, USERS.player);
    await world.settled();
};
const effectsOf = id => [...game.actors.get(id).effects.keys()];

test("a player's request removes quick effects, never a squad condition or an XP purchase", async () => {
    for (const effectId of ["ofSquad", "purchase", "boost"]) await send({ type: "quickEffect", op: { kind: "remove", effectId, actorUuids: ["Actor.member"] } });
    assert.deepEqual(effectsOf("member"), ["ofSquad", "purchase"]);
});

test("a player's request can't touch an actor outside the squads", async () => {
    for (const op of [{ kind: "remove", effectId: "boost" }, { kind: "removeGroup", group: "g1" }, { kind: "custom", spec: { dice: { boost: 1 } } }]) {
        await send({ type: "quickEffect", op: { ...op, actorUuids: ["Actor.npc"] } });
    }
    assert.deepEqual(effectsOf("npc"), ["boost", "ofSquad", "purchase"]);
});

test("a request with an unknown squad, status or sender changes no conditions", async () => {
    await send({ type: "squadCondition", op: { action: "add", condition: { squadId: "s9", statusId: "prone", name: "Prone" } } });
    await send({ type: "squadCondition", op: { action: "add", condition: { squadId: "s1", statusId: "dead", name: "Dead" } } });
    world.receive({ type: "squadCondition", op: { action: "add", condition: { squadId: "s1", statusId: "prone", name: "Prone" } } }, { id: "nobody" });
    await world.settled();
    assert.deepEqual(world.settings.squadConditions, []);
});

test("conditions added at the same moment by the GM and a player are both kept", async () => {
    const add = name => ({ action: "add", condition: { squadId: "s1", statusId: "prone", name } });
    world.receive({ type: "squadCondition", op: add("Player's") }, USERS.player);
    await runConditionOp(add("GM's"));
    await world.settled();
    assert.deepEqual(world.settings.squadConditions.map(c => c.name), ["Player's", "GM's"]);
});
