import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { MODULE_ID, USERS, stubFoundry } from "./foundry-stub.js";
import { LEVELS } from "./fixtures.js";
import { initGMRelay } from "../scripts/market/gm-relay.js";
import { initBuying } from "../scripts/market/market-shop.js";
import { initSelling } from "../scripts/market/market-sell.js";
import { creditsFor } from "../scripts/market/market-accounts.js";

const { player } = USERS;
const gear = (id, price, quantity = 1, more = {}) => ({ id, name: id, type: "gear", system: { price: { value: price }, quantity: { value: quantity } }, ...more });
const character = (id, owner, items = []) => ({ id, name: id, type: "character", ownership: { [owner]: LEVELS.OWNER }, system: { stats: { credits: { value: 1000 } } }, items });
const bought = { flags: { [MODULE_ID]: { marketBought: { character: "mine" } } } };
const ship = (id, owner, more) => ({ id, name: id, type: "vehicle", ownership: { [owner]: LEVELS.OWNER }, system: { stats: { cost: { value: 500 } } }, ...more });

function freshWorld() {
    return stubFoundry({
        settings: { marketOpen: true, marketHiddenFolders: ["hidden"] },
        items: [gear("kit", 100), gear("hidden", 100), gear("unpriced", 0)],
        actors: [
            character("mine", "player", [gear("rope", 50, 3), gear("junk", 0)]),
            character("theirs", "other", [gear("medal", 900)]),
            ship("myBoughtShip", "player", bought), ship("myOldShip", "player"), ship("theirShip", "other", bought)
        ]
    });
}

let world = freshWorld();
initGMRelay();
initBuying();
initSelling();
await world.fire("ready");
beforeEach(() => { world = freshWorld(); });

const ask = (type, message) => world.ask({ type, ...message }, player);
const credits = id => creditsFor(game.actors.get(id));
const owned = (id, name) => game.actors.get(id).items.find(item => item.name === name)?.system.quantity.value;

test("a player buys for their own character at the listed price, whatever else the request says", async () => {
    const reply = await ask("marketBuy", { uuid: "Item.kit", actorId: "mine", quantity: 2, free: true, price: 1, userId: "gm" });
    assert.equal(reply.error, undefined);
    assert.deepEqual(reply.to, ["player"]);
    assert.equal(credits("mine"), 800);
    assert.equal(owned("mine", "kit"), 2);
});

test("odd quantities can't give credits or break the limit", async () => {
    await ask("marketBuy", { uuid: "Item.kit", actorId: "mine", quantity: -5 });
    assert.equal(credits("mine"), 900);
    assert.match((await ask("marketBuy", { uuid: "Item.kit", actorId: "mine", quantity: 1e9 })).error, /Not enough credits/);
    assert.equal(credits("mine"), 900);
});

test("a player can't buy for others, hidden or unpriced things, or what an actor carries", async () => {
    for (const request of [
        { uuid: "Item.kit", actorId: "theirs" },
        { uuid: "Item.hidden", actorId: "mine" },
        { uuid: "Item.unpriced", actorId: "mine", free: true },
        { uuid: "Actor.theirs.Item.medal", actorId: "mine" },
        { uuid: "Actor.theirs", actorId: "mine" },
        { uuid: { toString: null }, actorId: "mine" },
        {}
    ]) assert.ok((await ask("marketBuy", request)).error, JSON.stringify(request));
    assert.deepEqual([credits("mine"), credits("theirs")], [1000, 1000]);
    assert.equal(game.actors.get("mine").items.size, 2);
});

test("a closed Market refuses a player's trades", async () => {
    world.settings.marketOpen = false;
    assert.match((await ask("marketBuy", { uuid: "Item.kit", actorId: "mine" })).error, /closed/);
    assert.match((await ask("marketSell", { entryId: "rope", actorId: "mine" })).error, /closed/);
    assert.equal(credits("mine"), 1000);
});

test("a sale brings at most the full price of what is there", async () => {
    const rope = game.actors.get("mine").items.find(item => item.name === "rope");
    await ask("marketSell", { actorId: "mine", entryId: rope.id, quantity: 99, share: 50, price: 1e6 });
    assert.equal(credits("mine"), 1150);
    assert.equal(owned("mine", "rope"), undefined);
});

test("a player can't sell others' things, unpriced things, or a vehicle that wasn't bought", async () => {
    for (const request of [
        { actorId: "theirs", entryId: "medal" },
        { actorId: "mine", entryId: "medal" },
        { actorId: "mine", entryId: "junk" },
        { actorId: "mine", entryId: "myOldShip" },
        { actorId: "mine", entryId: "theirShip" }
    ]) assert.ok((await ask("marketSell", request)).error, JSON.stringify(request));
    assert.equal(game.actors.size, 5);
    assert.deepEqual([credits("mine"), credits("theirs")], [1000, 1000]);
});

test("selling a bought vehicle deletes it and pays its price", async () => {
    await ask("marketSell", { actorId: "mine", entryId: "myBoughtShip" });
    assert.equal(credits("mine"), 1500);
    assert.equal(game.actors.has("myBoughtShip"), false);
});

test("two purchases at once can't spend the same credits", async () => {
    const buy = { uuid: "Item.kit", actorId: "mine", quantity: 6 };
    const replies = await Promise.all([ask("marketBuy", buy), ask("marketBuy", buy)]);
    assert.equal(replies.filter(reply => reply.error).length, 1);
    assert.equal(credits("mine"), 400);
});
