import { test } from "node:test";
import assert from "node:assert/strict";

import { categoryOf } from "../scripts/market/market-categories.js";
import { defaultFilters, filterEntries, marketEntry, sortEntries } from "../scripts/market/market-core.js";

const weapon = (name, skill, extra = {}) => categoryOf({ type: "weapon", name, system: { skill: { value: skill } }, ...extra });
const armour = (name, soak, defence) => categoryOf({ type: "armour", name, system: { soak: { value: soak }, defence: { value: defence } } });

test("weapons: by name, then by skill and range", () => {
    assert.equal(weapon("Heavy Pistol", "Ranged-Light"), "pistol");
    assert.equal(weapon("Submachine Gun", "Ranged-Light"), "smg");
    assert.equal(weapon("Light Machine Gun", "Gunnery"), "heavy");
    assert.equal(weapon("Grenade Launcher", "Gunnery"), "heavy");
    assert.equal(weapon("Frag Grenade", "Ranged-Light"), "explosive");
    assert.equal(weapon("Breaching Charge", "Mechanics"), "explosive");
    assert.equal(weapon("Marksman Rifle", "Ranged-Heavy"), "sniper");
    assert.equal(weapon("Storm Carbine", "Ranged-Heavy"), "rifle");
    assert.equal(weapon("Combat Knife", "Melee"), "melee");
    assert.equal(weapon("Something", "Ranged-Light"), "pistol");
    assert.equal(weapon("Something", "Ranged-Heavy", { system: { skill: { value: "Ranged-Heavy" }, range: { value: "Extreme" } } }), "sniper");
    assert.equal(weapon("Something", ""), "other");
});

test("omni-tools and amps, also by the folder of their strikes", () => {
    assert.equal(weapon("Omni-Tool - Basic", "Tech"), "omni");
    assert.equal(weapon("Cryo Strike", "Brawl", { folder: "Items › Omni-Tool Software" }), "omni");
    assert.equal(weapon("Amp - Unity", "Biotics"), "amp");
});

test("armour: by name, else by its protection", () => {
    assert.equal(armour("Hardsuit Armour - Light", 1, 1), "light");
    assert.equal(armour("Scout Armor (Medium)", 3, 1), "medium");
    assert.equal(armour("Scout Visor", 0, 0), "helmet");
    assert.equal(armour("Durable Clothing", 1, 0), "clothing");
    assert.equal(armour("Sealed Environmental Suit", 2, 0), "clothing");
    assert.equal(armour("Custom Plate", 2, 2), "heavy");
});

test("a GM's choice wins when it exists for the type; other types have no categories", () => {
    assert.equal(weapon("Heavy Pistol", "Ranged-Light", { chosen: "smg" }), "smg");
    assert.equal(weapon("Heavy Pistol", "Ranged-Light", { chosen: "helmet" }), "pistol");
    assert.equal(categoryOf({ type: "itemattachment", name: "Scope", system: { type: "weapon" } }), "weapon");
    assert.equal(categoryOf({ type: "itemattachment", name: "Jump Jets", folder: "Items › Armour › Attachments", system: { type: "all" } }), "armour");
    assert.equal(categoryOf({ type: "gear", name: "Rope" }), "");
});

test("category filters narrow only their own type; sorting by type groups categories", () => {
    const entry = (type, name, skill) => marketEntry({ uuid: name, type, name, system: { skill: { value: skill }, price: { value: 10 } } });
    const all = [entry("weapon", "Assault Rifle", "Ranged-Heavy"), entry("weapon", "Pistol", "Ranged-Light"), entry("gear", "Rope")];
    const names = filters => filterEntries(all, { ...defaultFilters(), ...filters }).map(e => e.name);
    assert.deepEqual(names({ categories: ["weapon:pistol"] }), ["Pistol", "Rope"]);
    assert.deepEqual(names({ types: ["weapon"], categories: ["weapon:pistol", "weapon:rifle"] }), ["Assault Rifle", "Pistol"]);
    assert.deepEqual(names({ query: "rifles" }), ["Assault Rifle"]);
    assert.deepEqual(sortEntries(all, "type").map(e => e.name), ["Pistol", "Assault Rifle", "Rope"]);
});
