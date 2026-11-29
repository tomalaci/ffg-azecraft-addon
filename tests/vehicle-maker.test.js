import { test } from "node:test";
import assert from "node:assert/strict";

import {
    DEFAULT_VEHICLE_IMAGE,
    DEFAULT_WEAPON_IMAGE,
    MAX_WEAPONS,
    buildVehicleData,
    draftFromVehicle,
    emptyVehicleDraft,
    normalizeVehicleDraft,
    plainDescription,
    priceHintText,
    silhouettePrices,
    validateVehicleDraft,
    weaponFromItem
} from "../scripts/market/vehicle-maker-core.js";

test("a blank draft has usable defaults", () => {
    const draft = emptyVehicleDraft();
    assert.equal(draft.name, "");
    assert.equal(draft.silhouette, 2);
    assert.equal(draft.hullTrauma, 10);
    assert.equal(draft.systemStrain, 10);
    assert.equal(draft.sensorRange, "Short");
    assert.deepEqual(draft.weapons, []);
    assert.deepEqual(validateVehicleDraft(draft), ["The vehicle needs a name."]);
});

test("numbers are clamped to the allowed ranges", () => {
    const draft = normalizeVehicleDraft({
        silhouette: 99, speed: -3, handling: -9, defenceFore: 7, defenceAft: "2", armour: 50,
        hullTrauma: 0, systemStrain: 9999, passengers: 1e7, encumbrance: -1, hardpoints: 80,
        price: 5e9, rarity: 30, consumables: "abc"
    });
    assert.equal(draft.silhouette, 10);
    assert.equal(draft.speed, 0);
    assert.equal(draft.handling, -6);
    assert.equal(draft.defenceFore, 4);
    assert.equal(draft.defenceAft, 2);
    assert.equal(draft.armour, 20);
    assert.equal(draft.hullTrauma, 1);
    assert.equal(draft.systemStrain, 500);
    assert.equal(draft.passengers, 100000);
    assert.equal(draft.encumbrance, 0);
    assert.equal(draft.hardpoints, 50);
    assert.equal(draft.price, 1e9);
    assert.equal(draft.rarity, 20);
    assert.equal(draft.consumables, 0);
    assert.equal(normalizeVehicleDraft({ handling: "4" }).handling, 4);
});

test("texts are trimmed and limited; unknown fields and bad paths are dropped", () => {
    const draft = normalizeVehicleDraft({ name: "  Mako  ", crew: " 1 pilot,\n 1 gunner ", description: "x".repeat(5000), img: "../etc/passwd.png", evil: 1, from: "not an id!" });
    assert.equal(draft.name, "Mako");
    assert.equal(draft.crew, "1 pilot, 1 gunner");
    assert.equal(draft.description.length, 4000);
    assert.equal(draft.img, "");
    assert.equal(draft.from, "");
    assert.equal("evil" in draft, false);
    assert.equal(normalizeVehicleDraft({ img: "icons/svg/car.svg" }).img, "icons/svg/car.svg");
});

test("weapons: at most 12, each cleaned, ranges from the given list", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ name: `Gun ${i}` }));
    assert.equal(normalizeVehicleDraft({ weapons: many }).weapons.length, MAX_WEAPONS);
    const [weapon] = normalizeVehicleDraft({ weapons: [{
        name: " Mass accelerator ", damage: 400, crit: -2, range: "Orbit", special: "a\nb",
        arcs: { fore: "on", aft: false, evil: true },
        qualities: [{ id: "abc123", rank: "3" }, { id: "abc123", rank: 1 }, { id: "../x" }, { id: "def456", rank: 0 }],
        source: "Actor.abc.Item.def"
    }] }).weapons;
    assert.equal(weapon.name, "Mass accelerator");
    assert.equal(weapon.damage, 100);
    assert.equal(weapon.crit, 0);
    assert.equal(weapon.range, "Short");
    assert.equal(weapon.special, "a b");
    assert.deepEqual(weapon.arcs, { fore: true, aft: false, port: false, starboard: false, dorsal: false, ventral: false });
    assert.deepEqual(weapon.qualities, [{ id: "abc123", rank: 3 }, { id: "def456", rank: 1 }]);
    assert.equal(weapon.source, "Actor.abc.Item.def");
    assert.equal(normalizeVehicleDraft({ weapons: [{ source: "JournalEntry.x" }] }).weapons[0].source, "");
    // The star wars range bands (no Engaged/Strategic, Close instead).
    const starwars = ["Close", "Short", "Medium", "Long", "Extreme"];
    assert.equal(normalizeVehicleDraft({ weapons: [{ range: "Close" }] }, { ranges: starwars }).weapons[0].range, "Close");
    assert.equal(normalizeVehicleDraft({ weapons: [{ range: "Strategic" }] }, { ranges: starwars }).weapons[0].range, "Short");
});

test("validation: weapons need a name and a fire arc", () => {
    const draft = normalizeVehicleDraft({ name: "Mako", weapons: [{ name: "Cannon" }, { name: "", arcs: {} }] });
    assert.deepEqual(validateVehicleDraft(draft), ["Weapon 2 needs a name.", "Weapon 2 needs a fire arc."]);
});

test("actor data: stats on the system's fields, weapons as ship weapons with quality copies", () => {
    const draft = normalizeVehicleDraft({
        name: "Mako", spaceShip: false, silhouette: 3, speed: 4, handling: -1,
        defenceFore: 1, defenceAft: 1, defencePort: 2, defenceStarboard: 2, armour: 4,
        hullTrauma: 18, systemStrain: 12, crew: "1 pilot & <1 gunner>", passengers: 4, encumbrance: 40,
        hardpoints: 2, sensorRange: "Medium", consumables: 2, consumablesDuration: "weeks",
        price: 45000, rarity: 7, restricted: true, description: "An infantry fighting vehicle.",
        weapons: [{ name: "Cannon", arcs: { fore: true, dorsal: true }, damage: 6, crit: 3, range: "Medium", qualities: [{ id: "q1", rank: 2 }, { id: "gone", rank: 1 }], special: "Turret" }]
    });
    const qualityItems = new Map([["q1", { _id: "q1", name: "Breach", type: "itemmodifier", system: { rank: 1, description: "x" } }]]);
    let n = 0;
    const data = buildVehicleData(draft, { newId: () => `new${++n}`, folder: "F1", ownership: { default: 2, u1: 3 }, qualityItems, flags: { m: { vehicleMaker: { createdBy: "u1" } } } });
    assert.equal(data.type, "vehicle");
    assert.equal(data.img, DEFAULT_VEHICLE_IMAGE);
    assert.equal(data.folder, "F1");
    assert.deepEqual(data.ownership, { default: 2, u1: 3 });
    assert.deepEqual(data.flags, { m: { vehicleMaker: { createdBy: "u1" } } });
    assert.deepEqual(data.prototypeToken, { actorLink: true, bar1: { attribute: "stats.hullTrauma" }, bar2: { attribute: "stats.systemStrain" } });
    const { stats } = data.system;
    assert.equal(data.system.spaceShip, false);
    assert.equal(stats.silhouette.value, 3);
    assert.deepEqual(stats.speed, { value: 0, max: 4 });
    assert.equal(stats.handling.value, -1);
    assert.deepEqual(stats.hullTrauma, { value: 0, min: 0, max: 18 });
    assert.deepEqual(stats.systemStrain, { value: 0, min: 0, max: 12 });
    // Silhouette 3: fore and aft only.
    assert.deepEqual(stats.shields, { fore: 1, aft: 1, port: 0, starboard: 0 });
    assert.equal(stats.armour.value, 4);
    assert.equal(stats.sensorRange.value, "Medium");
    assert.equal(stats.passengerCapacity.value, 4);
    assert.deepEqual(stats.encumbrance, { value: 0, min: 0, max: 40 });
    assert.equal(stats.cost.value, 45000);
    assert.deepEqual(stats.rarity, { value: 7, isrestricted: true });
    assert.equal(stats.customizationHardPoints.value, 2);
    assert.deepEqual(stats.consumables, { value: 2, duration: "weeks" });
    assert.equal(data.system.biography, "<p><strong>Crew:</strong> 1 pilot &amp; &lt;1 gunner&gt;</p><p>An infantry fighting vehicle.</p>");

    assert.equal(data.items.length, 1);
    const [weapon] = data.items;
    assert.equal(weapon.type, "shipweapon");
    assert.equal(weapon.img, DEFAULT_WEAPON_IMAGE);
    assert.deepEqual(weapon.system.firingarc, { fore: true, aft: false, port: false, starboard: false, dorsal: true, ventral: false });
    assert.deepEqual(weapon.system.skill, { value: "Gunnery" });
    assert.deepEqual(weapon.system.damage, { value: 6 });
    assert.deepEqual(weapon.system.crit, { value: 3 });
    assert.deepEqual(weapon.system.range, { value: "Medium" });
    assert.deepEqual(weapon.system.special, { value: "Turret" });
    assert.deepEqual(weapon.system.itemmodifier, [{ _id: "q1", id: "new1", name: "Breach", type: "itemmodifier", system: { rank: 2, rank_current: 2, description: "x" } }]);
    // The source property item is not changed.
    assert.equal(qualityItems.get("q1").system.rank, 1);

    const big = buildVehicleData(normalizeVehicleDraft({ ...draft, silhouette: 5 }), { img: "icons/svg/ship.svg", weaponImages: ["icons/svg/gun.svg"] });
    assert.deepEqual(big.system.stats.shields, { fore: 1, aft: 1, port: 2, starboard: 2 });
    assert.equal(big.img, "icons/svg/ship.svg");
    assert.equal(big.items[0].img, "icons/svg/gun.svg");
    assert.equal("folder" in big, false);
});

test("a ship weapon becomes a row; qualities are matched by name", () => {
    const qualities = [{ id: "q1", name: "Breach" }, { id: "q2", name: "Linked" }];
    const { weapon, missing } = weaponFromItem({
        name: "Twin cannon",
        system: {
            firingarc: { fore: true, aft: true }, damage: { value: "5" }, crit: { value: 4 }, range: { value: "Long" }, special: { value: "" },
            itemmodifier: [{ name: "Linked (active)", system: { rank: 1 } }, { name: "breach", system: { rank: 2 } }, { name: "Slow-firing", system: { rank: 1 } }]
        }
    }, { qualities, source: "Item.abc" });
    assert.equal(weapon.name, "Twin cannon");
    assert.equal(weapon.skill, "Gunnery");
    assert.equal(weaponFromItem({ name: "Ram", system: { skill: { value: "Piloting" } } }).weapon.skill, "Piloting");
    assert.equal(weapon.damage, 5);
    assert.equal(weapon.range, "Long");
    assert.equal(weapon.source, "Item.abc");
    assert.deepEqual(weapon.arcs, { fore: true, aft: true, port: false, starboard: false, dorsal: false, ventral: false });
    assert.deepEqual(weapon.qualities, [{ id: "q2", rank: 1 }, { id: "q1", rank: 2 }]);
    assert.deepEqual(missing, ["Slow-firing"]);
});

test("a draft from an existing vehicle round-trips the made vehicle's data", () => {
    const original = normalizeVehicleDraft({
        name: "Kodiak", img: "icons/svg/ship.svg", spaceShip: true, silhouette: 4, speed: 5, handling: 1,
        defenceFore: 2, defenceAft: 1, armour: 3, hullTrauma: 20, systemStrain: 15, crew: "1 pilot",
        passengers: 12, encumbrance: 60, hardpoints: 3, sensorRange: "Long", consumables: 1, consumablesDuration: "month",
        price: 120000, rarity: 6, restricted: false, description: "Shuttle.\n\nSecond paragraph & more.",
        weapons: [{ name: "Gun", arcs: { fore: true }, damage: 4, crit: 3, range: "Short", qualities: [{ id: "q1", rank: 2 }] }]
    });
    const qualityItems = new Map([["q1", { _id: "q1", name: "Breach", type: "itemmodifier", system: { rank: 1 } }]]);
    const data = buildVehicleData(original, { qualityItems, img: original.img });
    data.items[0]._id = "w1";
    const draft = draftFromVehicle(data, { qualities: [{ id: "q1", name: "Breach" }], id: "act1" });
    assert.deepEqual(draft, { ...original, from: "act1", weapons: [{ ...original.weapons[0], source: "Actor.act1.Item.w1" }] });
});

test("a draft from a book-style vehicle: speed falls back to value, HTML becomes plain text", () => {
    const draft = draftFromVehicle({ name: "Car", type: "vehicle", system: { biography: "<p>Fast <em>car</em>.<br>Red.</p><p>Second&nbsp;line</p>", stats: { speed: { value: 3 }, hullTrauma: { max: 0 }, sensorRange: { value: "Weird" } } }, items: [{ type: "weapon", name: "Not a ship weapon" }] });
    assert.equal(draft.speed, 3);
    assert.equal(draft.hullTrauma, 1);
    assert.equal(draft.sensorRange, "Short");
    assert.equal(draft.description, "Fast car.\nRed.\n\nSecond line");
    assert.deepEqual(draft.weapons, []);
    assert.equal(plainDescription("<p>a &lt;b&gt;</p>"), "a <b>");
});

test("price hint: range and median of priced vehicles of the same silhouette", () => {
    const vehicles = [
        { silhouette: 2, cost: 8000 }, { silhouette: 2, cost: 25000 }, { silhouette: 2, cost: 10000 },
        { silhouette: 2, cost: 14000 }, { silhouette: 2, cost: 0 }, { silhouette: 3, cost: 90000 }
    ];
    assert.deepEqual(silhouettePrices(2, vehicles), { count: 4, min: 8000, max: 25000, median: 12000 });
    assert.equal(priceHintText(2, vehicles), "Vehicles of silhouette 2 in the world: 4 cost 8,000–25,000 (median 12,000).");
    assert.equal(priceHintText(3, vehicles), "Vehicles of silhouette 3 in the world: 1 costs 90,000.");
    assert.equal(priceHintText(5, vehicles), "Vehicles of silhouette 5 in the world: none with a price.");
    assert.deepEqual(silhouettePrices(2, [{ silhouette: 2, cost: 5 }, { silhouette: 2, cost: 7 }, { silhouette: 2, cost: 100 }]), { count: 3, min: 5, max: 100, median: 7 });
    assert.equal(priceHintText(1, [{ silhouette: 1, cost: 500 }, { silhouette: 1, cost: 500 }]), "Vehicles of silhouette 1 in the world: 2 cost 500 (median 500).");
});
