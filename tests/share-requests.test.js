import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { DOMParser, Event, parseHTML } from "linkedom";

import { MODULE_ID, USERS, stubFoundry } from "./foundry-stub.js";

globalThis.DOMParser = class {
    parseFromString(html) { return new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html"); }
};
const { document } = parseHTML("<!doctype html><html><body></body></html>");
globalThis.document = document;

const SECRET = '<p>Open</p><section class="secret" id="s1"><p>The traitor</p></section><section class="secret revealed"><p>Known</p></section>';
const share = (kind, author) => ({ flags: { [MODULE_ID]: { share: { kind, author, time: 1 } } } });
const archive = { id: "archive", name: "Shared", flags: { [MODULE_ID]: { shareArchive: { created: 1 } } }, pages: [{ id: "page", name: "Map", ...share("text", "other") }] };

const freshWorld = ({ as = USERS.gm, journal = [] } = {}) => stubFoundry({ as, settings: { shareArchiveCurrent: "" }, journal });

let world = freshWorld();
const { stripSecrets, hasSecrets } = await import("../scripts/share/secrets.js");
const { initShareArchive } = await import("../scripts/share/share-archive.js");
const { initImageShare } = await import("../scripts/share/image-share.js");
const { initShareText, ShareTextApp } = await import("../scripts/share/share-text.js");
initShareArchive();
initImageShare();
initShareText();
await world.fire("ready");
beforeEach(() => { world = freshWorld(); });

const send = async (message, sender = USERS.player) => {
    world.receive(message, sender);
    await world.settled();
};
const archives = () => game.journal.contents;
const pages = () => archives().flatMap(entry => entry.pages.contents);

test("stripping secrets removes the unrevealed ones, nested or not, and keeps the rest", () => {
    assert.equal(hasSecrets(SECRET), true);
    const clean = stripSecrets(`<div>${SECRET}</div>`);
    assert.doesNotMatch(clean, /traitor/);
    assert.match(clean, /Open/);
    assert.match(clean, /Known/);
    assert.equal(hasSecrets(clean), false);
    assert.equal(stripSecrets("<p>Nothing & more</p>"), "<p>Nothing & more</p>");
});

test("the archive never stores unrevealed secrets and credits the real sender", async () => {
    await send({ type: "shareStore", share: { kind: "text", title: "Notes", html: SECRET, author: "gm" }, from: "gm" });
    const [page] = pages();
    assert.doesNotMatch(page.text.content, /traitor/);
    assert.match(page.text.content, /Open/);
    assert.equal(page.getFlag(MODULE_ID, "share").author, "player");
});

test("text sent to players has no unrevealed secrets", async () => {
    const app = new ShareTextApp();
    Object.assign(app, { html: SECRET, heading: "Notes", keep: false });
    ShareTextApp.DEFAULT_OPTIONS.actions.share.call(app);
    const [message] = world.sent;
    assert.equal(message.type, "shareText");
    assert.match(message.html, /Open/);
    assert.doesNotMatch(message.html, /traitor/);
});

test("a journal page dropped into Share Text arrives without its unrevealed secrets", async () => {
    world = freshWorld({ journal: [{ id: "notes", pages: [{ id: "page", name: "Notes", type: "text", text: { content: SECRET } }] }] });
    foundry.applications.elements = { HTMLProseMirrorElement: { create: () => document.createElement("div") } };
    foundry.applications.ux.TextEditor.implementation.getDragEventData = () => ({ uuid: "JournalEntry.notes.JournalEntryPage.page" });
    const app = new ShareTextApp();
    app.element = document.createElement("div");
    app.element.innerHTML = "<div data-azst-drop></div><div data-azst-editor></div><input data-azst-title><input data-azsh-everyone>";
    await app._onRender({}, {});
    app.element.querySelector("[data-azst-drop]").dispatchEvent(new Event("drop"));
    await world.settled();
    assert.match(app.html, /Open/);
    assert.doesNotMatch(app.html, /traitor/);
});

test("players delete only their own shares and can't start archives", async () => {
    world = freshWorld({ journal: [archive] });
    await send({ type: "shareDelete", uuid: "JournalEntry.archive.JournalEntryPage.page", userId: "other" });
    await send({ type: "shareNewArchive", name: "Mine", userId: "gm" });
    assert.equal(pages().length, 1);
    assert.equal(archives().length, 1);
    await send({ type: "shareDelete", uuid: "JournalEntry.archive.JournalEntryPage.page" }, USERS.other);
    assert.equal(pages().length, 0);
});

test("only pages of the share archive can be deleted by request", async () => {
    world = freshWorld({ journal: [{ ...archive, pages: [{ id: "page", name: "GM notes" }] }] });
    await send({ type: "shareDelete", uuid: "JournalEntry.archive.JournalEntryPage.page" });
    await send({ type: "shareDelete", uuid: "JournalEntry.archive.JournalEntryPage.page" }, { id: "gm" });
    await send({ type: "shareDelete", uuid: "JournalEntry.archive" });
    assert.equal(pages().length, 1);
});

test("two shares at once make one folder, one archive and, for the same image, one page", async () => {
    const image = { type: "shareStore", share: { kind: "image", src: "icons/a.png" } };
    world.receive(image, USERS.player);
    world.receive(image, USERS.other);
    world.receive({ type: "shareStore", share: { kind: "text", html: "<p>Hi</p>" } }, USERS.player);
    await world.settled();
    assert.equal(game.folders.size, 1);
    assert.equal(archives().length, 1);
    assert.equal(pages().length, 2);
});

test("a shown image names its real sender", async () => {
    world = freshWorld({ as: USERS.other });
    await send({ type: "shareImage", to: null, from: "gm", title: "Shared by GM", src: "icons/a.png", caption: "Look" });
    assert.equal(world.shown.window.title, "Shared by Player: Look");
    world.shown = null;
    await send({ type: "shareImage", to: ["player"], src: "icons/a.png" }, USERS.gm);
    await send({ type: "shareImage", to: null, src: "icons/a.png" }, { id: "nobody" });
    assert.equal(world.shown, null);
});

test("shown text names its real sender and is cleaned before it is displayed", async () => {
    world = freshWorld({ as: USERS.other });
    foundry.utils.cleanHTML = html => html.replace(/<script>.*?<\/script>/g, "").replace(/ onerror="[^"]*"/g, "");
    let enrichOptions;
    foundry.applications.ux.TextEditor.implementation.enrichHTML = async (html, options) => {
        enrichOptions = options;
        return html;
    };
    await send({ type: "shareText", to: null, from: "gm", title: "Shared by GM", heading: "Orders", html: '<p>Go</p><script>steal()</script><img src="x" onerror="steal()">' });
    assert.equal(world.rendered.options.window.title, "Shared by Player: Orders");
    const shown = await world.rendered._renderHTML();
    assert.match(shown.innerHTML, /Go/);
    assert.doesNotMatch(shown.innerHTML, /steal/);
    assert.equal(enrichOptions.secrets, false);
});
