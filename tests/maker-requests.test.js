import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { MODULE_ID, USERS, stubFoundry } from "./foundry-stub.js";
import { LEVELS } from "./fixtures.js";

const { player } = USERS;
const property = (id, more) => ({ id, name: id, type: "itemmodifier", system: {}, ...more });
const FOLDERS = {
    "icons": { private: false, dirs: ["icons/open", "icons/Secret%20Plans"], privateDirs: ["icons/Secret%20Plans"], files: ["icons/a.svg"] },
    "icons/Secret Plans": { private: true, dirs: [], privateDirs: [], files: ["icons/Secret%20Plans/boss.webp"] },
    "icons/Secret Plans/Deeper": { private: true, dirs: [], privateDirs: [], files: ["icons/Secret%20Plans/Deeper/map.webp"] }
};

function freshWorld() {
    const world = stubFoundry({
        settings: { itemMakerIconPaths: ["icons"], marketOpen: true, marketHiddenFolders: [] },
        items: [
            property("pierce"), property("theirs", { ownership: { default: 0, player: LEVELS.OWNER } }),
            property("everyones", { ownership: { default: LEVELS.OWNER } }), property("gms", { ownership: { default: 0, gm: LEVELS.OWNER } }),
            { id: "cannon", name: "cannon", type: "shipweapon", img: "worlds/x/cannon.webp" }
        ],
        actors: [{ id: "mako", name: "mako", type: "vehicle", img: "worlds/x/mako.webp", system: { stats: {} } }]
    });
    foundry.applications.apps.FilePicker.implementation.browse = async (source, path) => FOLDERS[path];
    return world;
}

let world = freshWorld();
const { initItemMaker, propertyItems } = await import("../scripts/item-maker/item-maker.js");
initItemMaker();
await world.fire("ready");
beforeEach(() => {
    world = freshWorld();
    world.settings.itemMakerPriceTable = {};
});

const ask = (type, message) => world.ask({ type, ...message }, player);

test("properties a player can edit are left out", () => {
    assert.deepEqual(propertyItems().map(item => item.id), ["gms", "pierce"]);
});

test("a player never gets the contents or the names of private folders, even before their parent was listed", async () => {
    for (const path of ["icons/Secret Plans", "icons/Secret%20Plans", "icons/Secret Plans/Deeper"]) {
        const reply = await ask("itemMakerBrowse", { path, forPlayer: false });
        assert.match(reply.error, /private/);
        assert.equal(reply.result, null);
    }
    assert.deepEqual((await ask("itemMakerBrowse", { path: "icons" })).result, { dirs: ["icons/open"], files: ["icons/a.svg"] });
});

test("a player can't list folders outside the icon folders", async () => {
    for (const path of ["worlds/x", "icons/../worlds", "", null]) assert.match((await ask("itemMakerBrowse", { path })).error, /not one of the icon folders/);
});

test("an item from a forged draft is the sender's, with a checked image, GM properties and the table's price", async () => {
    const { error, result } = await ask("itemMakerCreate", {
        draft: {
            name: "<b>Gun</b>", type: "gear", img: "worlds/x/handout.webp", price: 1, basePrice: 200, ownership: { default: 3 }, folder: "elsewhere",
            properties: [{ id: "theirs", rank: 1 }, { id: "pierce", rank: 1 }], flags: { other: true }
        }
    });
    assert.equal(error, undefined);
    const item = await fromUuid(result.uuid);
    assert.notEqual(item.img, "worlds/x/handout.webp");
    assert.deepEqual(item.ownership, { default: LEVELS.OBSERVER, player: LEVELS.OWNER });
    assert.equal(item.folder.name, "Player");
    assert.deepEqual(Object.keys(item.flags), [MODULE_ID]);
    assert.equal(item.flags[MODULE_ID].itemMaker.createdBy, "player");
    assert.deepEqual(item.system.itemmodifier.map(p => p.name), ["pierce"]);
    assert.ok(item.system.price.value >= 200);
});

test("a vehicle from a forged draft is the sender's, and images come only from icon folders or what it copies", async () => {
    const weapon = { name: "Gun", source: "Item.cannon", qualities: [{ id: "theirs", rank: 1 }, { id: "pierce", rank: 2 }] };
    const make = async draft => {
        const { error, result } = await ask("vehicleMakerCreate", { draft: { name: "Tank", ownership: { default: 3 }, ...draft } });
        assert.equal(error, undefined);
        return fromUuid(result.uuid);
    };
    const forged = await make({ img: "worlds/x/handout.webp", weapons: [{ ...weapon, img: "worlds/x/handout.webp", source: "Actor.mako" }, weapon] });
    assert.match(forged.img, /defaults\/actors\/vehicle/);
    assert.deepEqual(forged.ownership, { default: LEVELS.OBSERVER, player: LEVELS.OWNER });
    const [first, second] = forged.items.contents;
    assert.match(first.img, /defaults\/items\/weapon/);
    assert.equal(second.img, "worlds/x/cannon.webp");
    assert.deepEqual(second.system.itemmodifier.map(p => p.name), ["pierce"]);

    assert.equal((await make({ img: "worlds/x/mako.webp", from: "mako" })).img, "worlds/x/mako.webp");
    assert.equal((await make({ img: "icons/a.svg" })).img, "icons/a.svg");
});

test("drafts without a name are refused and two requests at once share one folder", async () => {
    assert.ok((await ask("itemMakerCreate", {})).error);
    await Promise.all(["A", "B"].map(name => ask("itemMakerCreate", { draft: { name, type: "gear" } })));
    assert.deepEqual(game.folders.map(folder => folder.name), ["Item Maker", "Player"]);
});
