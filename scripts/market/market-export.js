/**
 * Market › export: a price list as a journal entry everyone can read (found again by its flag).
 */

import { priceListHtml } from "./market-core.js";

const MODULE_ID = "ffg-azecraft-addon";
const JOURNAL_FLAG = "marketPriceList";

/** Write the rows into the price list's journal entry, and open it (GM). */
export async function exportPriceList(rows) {
    if (!rows.length) {
        ui.notifications.warn("Nothing to export: no rows pass the filters.");
        return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const html = priceListHtml(rows, { note: `From the Market on ${date}: ${rows.length} entries, as filtered and sorted there. Export again to refresh.` });
    let journal = game.journal.find(j => j.getFlag(MODULE_ID, JOURNAL_FLAG));
    if (journal) {
        const page = journal.pages.contents[0];
        if (page) await page.update({ "text.content": html });
        else await journal.createEmbeddedDocuments("JournalEntryPage", [{ name: "Price list", type: "text", text: { content: html } }]);
    } else {
        journal = await JournalEntry.implementation.create({
            name: "Price list",
            ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
            flags: { [MODULE_ID]: { [JOURNAL_FLAG]: true } },
            pages: [{ name: "Price list", type: "text", text: { content: html } }]
        });
    }
    ui.notifications.info(`Price list exported (${rows.length} entries).`);
    journal?.sheet?.render(true);
}
