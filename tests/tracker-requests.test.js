import { test } from "node:test";
import assert from "node:assert/strict";

import { MODULE_ID, makeDocument, stubFoundry } from "./foundry-stub.js";

const world = stubFoundry({
    settings: { campaignLedgerUuid: "JournalEntry.ledger" },
    journal: [{ id: "ledger", name: "Reputation", flags: { [MODULE_ID]: { ledger: { kind: "reputation", entries: [] } } } }]
});
const attempts = [];
let failures = 0;
JournalEntryPage.implementation.create = async (data, { parent }) => {
    attempts.push(data._id);
    const page = makeDocument("JournalEntryPage", data, parent);
    parent.pages.set(page.id, page);
    if (failures-- > 0) throw new Error("no answer from the server");
    return page;
};
const { TrackerApp } = await import("../scripts/mission-dashboard/tracker-app.js");
const { recordAdjustment } = await import("../scripts/mission-dashboard/trackers.js");

const adjustment = { target: { kind: "fame" }, delta: 2, reason: "Saved the colony" };
const pages = game.journal.get("ledger").pages;

test("recording the same event twice makes one page", async () => {
    const first = await recordAdjustment("reputation", { ...adjustment, eventId: "event1" });
    assert.equal(await recordAdjustment("reputation", { ...adjustment, eventId: "event1" }), first);
    assert.equal(pages.size, 1);
});

test("submitting again after an error the server had already saved records the change once", async () => {
    pages.clear();
    attempts.length = 0;
    failures = 1;
    console.error = () => {};
    let asked = 0;
    foundry.applications.api.DialogV2.input = async () => {
        asked++;
        return { targetKey: "fame", delta: "2", reason: "Saved the colony", sessionLabel: "" };
    };
    await TrackerApp.DEFAULT_OPTIONS.actions.adjust.call(new TrackerApp("reputation"), null, { dataset: {} });
    assert.equal(asked, 2);
    assert.equal(world.warnings.length, 1);
    assert.equal(pages.size, 1);
    assert.equal(attempts.length, 1);
});
