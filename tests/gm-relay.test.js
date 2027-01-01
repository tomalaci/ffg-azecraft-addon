import { test } from "node:test";
import assert from "node:assert/strict";

import { registerRelay, request } from "../scripts/market/gm-relay.js";

const gm = { isGM: true };
globalThis.game = { user: gm, users: { activeGM: gm } };
const pause = () => new Promise(resolve => setTimeout(resolve, 5));

test("the active GM's own requests run here, one at a time, even after one fails", async () => {
    const log = [];
    registerRelay("work", async ({ name, fail }, user) => {
        log.push(`${name} starts`);
        await pause();
        log.push(`${name} ends`);
        if (fail) throw new Error("failed");
        return user === gm;
    });
    const first = assert.rejects(request("work", { name: "a", fail: true }), /failed/);
    assert.equal(await request("work", { name: "b" }), true);
    await first;
    assert.deepEqual(log, ["a starts", "a ends", "b starts", "b ends"]);
});

test("a request that only reads does not wait for the queue", async () => {
    registerRelay("slow", pause);
    registerRelay("read", async () => "listing", { queued: false });
    const order = [];
    await Promise.all([request("slow", {}).then(() => order.push("slow")), request("read", {}).then(() => order.push("read"))]);
    assert.deepEqual(order, ["read", "slow"]);
});

test("without a GM online a player's request fails at once", async () => {
    globalThis.game = { user: { isGM: false }, users: { activeGM: null } };
    await assert.rejects(request("work", {}), /GM needs to be online/);
});
