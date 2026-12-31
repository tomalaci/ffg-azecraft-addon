import { test } from "node:test";
import assert from "node:assert/strict";

import { attachmentTargets, cleanQuantity, creditsOf, deliveryOf, freeVehicleHardpoints, purchaseProblem } from "../scripts/market/shop-core.js";

const attachment = (type, hp) => ({ type, hardpoints: { value: hp } });

test("credits read from numbers and from sheet text", () => {
    assert.equal(creditsOf(714), 714);
    assert.equal(creditsOf("1,250"), 1250);
    assert.equal(creditsOf(undefined), 0);
    assert.equal(creditsOf(""), 0);
});

test("quantity: whole, within limits, and one for what is fitted or flown", () => {
    assert.equal(cleanQuantity("gear", "3"), 3);
    assert.equal(cleanQuantity("gear", -5), 1);
    assert.equal(cleanQuantity("gear", "x"), 1);
    assert.equal(cleanQuantity("weapon", 1000), 99);
    assert.equal(cleanQuantity("vehicle", 5), 1);
    assert.equal(deliveryOf("shipattachment"), "vehicle");
});

test("attachments go on fitting items with enough hard points left", () => {
    const items = [
        { id: "a", name: "Rifle", type: "weapon", system: { hardpoints: { value: 3, adjusted: 3 }, itemattachment: [{ system: attachment("weapon", 2) }] } },
        { id: "b", name: "Pistol", type: "weapon", system: { hardpoints: { value: 2 } } },
        { id: "c", name: "Vest", type: "armour", system: { hardpoints: { value: 4 } } },
        { id: "d", name: "Rope", type: "gear", system: {} }
    ];
    const ids = kind => attachmentTargets(kind, items).map(t => t.id);
    assert.deepEqual(ids(attachment("weapon", 1)), ["b", "a"]);
    assert.deepEqual(ids(attachment("weapon", 2)), ["b"]);
    assert.deepEqual(ids(attachment("all", 1)), ["c", "b", "a"]);
    assert.deepEqual(ids(attachment("armour", 5)), []);
});

test("vehicle attachments use the vehicle's hard points", () => {
    const system = { stats: { customizationHardPoints: { value: 3 } } };
    assert.equal(freeVehicleHardpoints(system, [{ type: "shipattachment", system: attachment("all", 2) }, { type: "shipweapon", system: attachment("all", 1) }]), 1);
});

test("a purchase needs an open Market, a price and the credits", () => {
    const buy = { price: 100, quantity: 2, credits: 200 };
    assert.equal(purchaseProblem(buy), "");
    assert.match(purchaseProblem({ ...buy, credits: 199 }), /Not enough credits: 200 needed, 199 available/);
    assert.match(purchaseProblem({ ...buy, open: false }), /closed/);
    assert.equal(purchaseProblem({ ...buy, open: false, isGM: true }), "");
    assert.match(purchaseProblem({ ...buy, price: 0 }), /no price/);
    assert.equal(purchaseProblem({ ...buy, price: 0, credits: 0, isGM: true, free: true }), "");
    assert.match(purchaseProblem({ ...buy, credits: 0, free: true }), /Not enough/);
});
