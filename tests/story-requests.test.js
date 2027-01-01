import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { USERS, stubFoundry } from "./foundry-stub.js";

const SPEND = { type: "useStoryPoint", side: "squad" };

function freshWorld() {
    globalThis.document = { body: { classList: { add() {} } } };
    return stubFoundry({
        settings: {
            storyPointsEnabled: true, storyPointsSquadName: "Hope", storyPointsThreatName: "Doom",
            storyPointsBySquad: { owner: "s1", pools: { s2: { squad: 5, threat: 0 } } },
            squads: { squads: [{ id: "s1", name: "One" }, { id: "s2", name: "Two" }] }, activeSquadId: "s1",
            dPoolLight: 1, dPoolDark: 2
        }
    });
}

let world = freshWorld();
const { initStoryPoints } = await import("../scripts/story-points/story-points.js");
initStoryPoints();
await world.fire("ready");
beforeEach(() => { world = freshWorld(); });

const pool = () => [world.settings.dPoolLight, world.settings.dPoolDark];
const switchTo = id => {
    world.settings.activeSquadId = id;
    return world.fire("updateSetting", { key: "ffg-azecraft-addon.activeSquadId" });
};

test("a spend is the sender's, whoever the message names", async () => {
    world.receive({ ...SPEND, userId: "other", from: "other", author: "other" }, USERS.player);
    await world.settled();
    assert.deepEqual(pool(), [0, 3]);
    assert.deepEqual(world.chat.map(message => message.author), ["player"]);
});

test("players can't spend the GM's points, and unknown senders spend nothing", async () => {
    world.receive({ ...SPEND, side: "threat" }, USERS.player);
    world.receive(SPEND, { id: "nobody" });
    await world.settled();
    assert.deepEqual(pool(), [1, 2]);
});

test("two spends at once with one point left: one goes through, the other is told", async () => {
    world.receive(SPEND, USERS.player);
    world.receive(SPEND, USERS.other);
    await world.settled();
    assert.deepEqual(pool(), [0, 3]);
    assert.equal(world.chat[0].author, "player");
    assert.match(world.chat[1].content, /did not go through/);
    assert.ok(world.chat[1].whisper.includes("other"));
});

test("a spend during a squad switch comes off the squad that is then active", async () => {
    await Promise.all([switchTo("s2"), world.receive(SPEND, USERS.player)]);
    await world.settled();
    assert.deepEqual(pool(), [4, 1]);
    assert.deepEqual(world.settings.storyPointsBySquad, { owner: "s2", pools: { s1: { squad: 1, threat: 2 } } });
});

test("the old squad's points are saved even if the new squad's can't be loaded, and later spends still work", async () => {
    world.beforeSave = key => {
        if (key !== "dPoolLight") return;
        world.beforeSave = null;
        throw new Error("connection lost");
    };
    switchTo("s2");
    world.receive(SPEND, USERS.player);
    await world.settled();
    assert.deepEqual(world.settings.storyPointsBySquad.pools.s1, { squad: 1, threat: 2 });
    assert.equal(world.chat.length, 1);
});
