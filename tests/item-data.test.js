import { test } from "node:test";
import assert from "node:assert/strict";

import { completeItemData } from "../scripts/market/item-data.js";

const values = effect => Object.fromEntries(effect.changes.map(c => [c.key.replace("system.stats.", ""), c.value]));

test("armour gets its soak, defence and encumbrance, off until it is worn", () => {
    const { effects: [effect], system } = completeItemData({ type: "armour", system: { soak: { value: 2 }, defence: { value: 1 }, encumbrance: { value: 4 } } });
    assert.deepEqual(values(effect), { "encumbrance.value": "4", "defence.melee": "1", "defence.ranged": "1", "soak.value": "2" });
    assert.equal(effect.disabled, true);
    assert.equal(system.encumbrance.adjusted, 4);
});

test("an existing inherent effect gets the item's numbers; other effects stay", () => {
    const effects = [{ name: "attr1", changes: [] }, { name: "(inherent)", _id: "x", disabled: false, changes: [{ key: "system.stats.encumbrance.value", value: "0" }] }];
    const [inherent, other] = completeItemData({ type: "weapon", name: "Gun", system: { encumbrance: { value: 3 } }, effects }).effects;
    assert.equal(other, effects[0]);
    assert.deepEqual(values(inherent), { "encumbrance.value": "3" });
    assert.equal(inherent._id, "x");
});

test("types without one are left alone", () => {
    const data = { type: "itemattachment", system: {} };
    assert.equal(completeItemData(data), data);
});
