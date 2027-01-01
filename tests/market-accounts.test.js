import { test } from "node:test";
import assert from "node:assert/strict";

import { creditsFor, settle } from "../scripts/market/market-accounts.js";

/** A character that only knows its credits; `failAt` makes that update (1 = the first) fail. */
function character(credits, { failAt = 0 } = {}) {
    const actor = { _source: { system: { stats: { credits: { value: credits } } } }, updates: 0 };
    actor.update = async changes => {
        if (++actor.updates === failAt) throw new Error("not saved");
        actor._source.system.stats.credits.value = changes["system.stats.credits.value"];
    };
    return actor;
}

test("settling changes the credits and returns what the work made", async () => {
    const actor = character("1,000");
    assert.equal(await settle(actor, -250, async () => "item"), "item");
    assert.equal(creditsFor(actor), 750);
});

test("credits move back when the work fails, keeping other changes made meanwhile", async () => {
    for (const delta of [-250, 250]) {
        const actor = character(1000);
        await assert.rejects(settle(actor, delta, async () => {
            actor._source.system.stats.credits.value += 40;
            throw new Error("no room");
        }), /no room/);
        assert.equal(creditsFor(actor), 1040);
    }
});

test("nothing is handed over or taken when the credits can't be changed", async () => {
    let done = false;
    await assert.rejects(settle(character(1000, { failAt: 1 }), 250, async () => { done = true; }), /not saved/);
    assert.equal(done, false);
});

test("a free trade leaves the credits alone", async () => {
    const actor = character(1000);
    await settle(actor, 0, async () => {});
    assert.equal(actor.updates, 0);
});
