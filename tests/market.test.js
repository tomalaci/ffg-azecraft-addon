import { test } from "node:test";
import assert from "node:assert/strict";

import { defaultFilters, filterEntries, marketEntry, priceListHtml, rarityDifficulty, sortEntries, statsSummary } from "../scripts/market/market-core.js";

const pistol = marketEntry({ uuid: "Item.a", type: "weapon", name: "Pistol", system: { skill: { value: "Ranged" }, damage: { value: 6 }, crit: { value: 3 }, range: { value: "Medium" }, price: { value: 400 }, rarity: { value: 4 }, encumbrance: { value: 1 } }, folder: "Book › Weapons" });
const knife = marketEntry({ uuid: "Item.b", type: "weapon", name: "Knife", system: { skill: { value: "Melee" }, damage: { value: 1 }, crit: { value: 3 }, price: { value: 25 }, rarity: { value: 1 } } });
const rifle = marketEntry({ uuid: "Item.c", type: "weapon", name: "Rifle", system: { price: { value: 2000 }, rarity: { value: 7, isrestricted: true } }, folder: "Book › Weapons › Military" });
const rope = marketEntry({ uuid: "Item.d", type: "gear", name: "Rope", system: {} });
const bike = marketEntry({ uuid: "Actor.e", type: "vehicle", name: "Skybike", system: { stats: { silhouette: { value: 2 }, speed: { value: 0, max: 4 }, handling: { value: 1 }, armour: { value: 1 }, hullTrauma: { max: 6 }, systemStrain: { max: 5 }, cost: { value: 9000 }, rarity: { value: 5 }, encumbrance: { max: 4 } } } });
const all = [pistol, knife, rifle, rope, bike];

test("vehicle rows read price, rarity and capacity from their stats", () => {
    assert.equal(bike.price, 9000);
    assert.equal(bike.rarity, 5);
    assert.equal(bike.encumbrance, 4);
    assert.equal(bike.stats, "Sil 2 · Speed 4 · Handling 1 · Armour 1 · HT 6 · SS 5");
});

test("stats lines: melee damage adds to Brawn, no crit shows a dash", () => {
    assert.equal(knife.stats, "Melee · Dam +1 · Crit 3");
    assert.equal(statsSummary("weapon", { skill: { value: "Ranged" }, damage: { value: 5 }, crit: { value: 0 }, range: { value: "Long" } }), "Ranged · Dam 5 · Crit – · Range Long");
    assert.equal(statsSummary("shipweapon", { damage: { value: 3 }, crit: { value: 4 }, range: { value: "Close" }, firingarc: { fore: true, aft: false } }), "Dam 3 · Crit 4 · Range Close · fore");
});

test("stats lines end with a weapon's qualities and the item's note", () => {
    const system = { skill: { value: "Ranged" }, damage: { value: 7 }, crit: { value: 2 }, range: { value: "Medium" }, itemmodifier: [{ name: "Pierce (passive)", system: { rank: 1 } }] };
    assert.equal(marketEntry({ type: "weapon", name: "Gun", system, note: "charges" }).stats, "Ranged · Dam 7 · Crit 2 · Range Medium · Pierce 1 · charges");
});

test("unpriced rows are hidden unless asked for", () => {
    assert.deepEqual(filterEntries(all).map(e => e.name), ["Pistol", "Knife", "Rifle", "Skybike"]);
    assert.equal(filterEntries(all, { ...defaultFilters(), unpriced: true }).length, 5);
});

test("filters: type, rarity and price ranges, restricted, folder, words", () => {
    const names = filters => filterEntries(all, { ...defaultFilters(), ...filters }).map(e => e.name);
    assert.deepEqual(names({ types: ["vehicle"] }), ["Skybike"]);
    assert.deepEqual(names({ rarityMin: 4, rarityMax: 5 }), ["Pistol", "Skybike"]);
    assert.deepEqual(names({ priceMin: "100", priceMax: "" }), ["Pistol", "Rifle", "Skybike"]);
    assert.deepEqual(names({ restricted: "only" }), ["Rifle"]);
    assert.deepEqual(names({ restricted: "hide" }).includes("Rifle"), false);
    assert.deepEqual(names({ folder: "Book › Weapons" }), ["Pistol", "Rifle"]);
    assert.deepEqual(names({ folder: "Book › Weap" }), []);
    assert.deepEqual(names({ query: "melee kni" }), ["Knife"]);
    assert.deepEqual(names({ query: "vehicle" }), ["Skybike"]);
});

test("sorting, with names breaking ties", () => {
    assert.deepEqual(sortEntries(all).map(e => e.name), ["Rope", "Knife", "Pistol", "Rifle", "Skybike"]);
    assert.deepEqual(sortEntries(all, "price", "desc").map(e => e.name), ["Skybike", "Rifle", "Pistol", "Knife", "Rope"]);
    assert.deepEqual(sortEntries(all, "type").map(e => e.name), ["Pistol", "Rifle", "Knife", "Rope", "Skybike"]);
    assert.deepEqual(sortEntries(all, "rarity", "desc").map(e => e.name).slice(0, 2), ["Rifle", "Skybike"]);
});

test("rarity sets the difficulty to find an item", () => {
    assert.deepEqual(rarityDifficulty(0), { label: "Simple", dice: 0, upgrades: 0 });
    assert.equal(rarityDifficulty(5).label, "Average");
    assert.equal(rarityDifficulty(9).dice, 4);
    assert.deepEqual(rarityDifficulty(12), { label: "Formidable", dice: 5, upgrades: 2 });
});

test("the journal price list groups by type and links each row", () => {
    const html = priceListHtml(sortEntries([pistol, bike, rifle]), { note: "As of <now>" });
    assert.match(html, /^<p>As of &lt;now&gt;<\/p><h2>Weapons<\/h2>/);
    assert.ok(html.indexOf("<h2>Weapons</h2>") < html.indexOf("<h2>Vehicles</h2>"));
    assert.match(html, /@UUID\[Item\.c\]\{Rifle\}<\/td><td>2,000<\/td><td>7 \(R\)<\/td><td>0<\/td>/);
});

test("qualities read as a short list", async () => {
    const { qualitiesText } = await import("../scripts/market/market-core.js");
    assert.equal(qualitiesText([
        { name: "Linked (active)", system: { rank: 3, rank_current: 3 } },
        { name: "Auto-fire (active)", system: { rank: 1 } },
        { name: "Pierce", system: { rank: 2, rank_current: null } },
        { name: "" }
    ]), "Linked 3, Auto-fire, Pierce 2");
    assert.equal(qualitiesText(undefined), "");
});

test("hard points: room on weapons, armour and vehicles, use by attachments, none on gear", () => {
    const hp = (type, system) => marketEntry({ uuid: type, type, name: type, system }).hardpoints;
    assert.equal(hp("weapon", { hardpoints: { value: 3 } }), 3);
    assert.equal(hp("itemattachment", { hardpoints: { value: 2 } }), 2);
    assert.equal(hp("vehicle", { stats: { customizationHardPoints: { value: 4 } } }), 4);
    assert.equal(hp("gear", {}), null);
});

test("sorting by hard points keeps entries without them last", () => {
    const entry = (name, type, value) => marketEntry({ uuid: name, type, name, system: { hardpoints: { value } } });
    const rows = [entry("Rope", "gear"), entry("Big", "weapon", 4), entry("Small", "weapon", 1)];
    assert.deepEqual(sortEntries(rows, "hardpoints").map(e => e.name), ["Small", "Big", "Rope"]);
    assert.deepEqual(sortEntries(rows, "hardpoints", "desc").map(e => e.name), ["Big", "Small", "Rope"]);
});
