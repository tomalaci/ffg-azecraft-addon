import { stripSecrets } from "./secrets.js";

const MODULE_ID = "ffg-azecraft-addon";
const SOCKET = `module.${MODULE_ID}`;
const FOLDER_NAME = "Shared Content";
const FOLDER_FLAG = "shareFolder";
const ARCHIVE_FLAG = "shareArchive";
const PAGE_FLAG = "share";
const CURRENT = "shareArchiveCurrent";

const esc = text => foundry.utils.escapeHTML(String(text ?? ""));

function isActiveGM() {
    return game.user.isGM && game.user === game.users.activeGM;
}

export function archives() {
    return game.journal.filter(entry => entry.getFlag(MODULE_ID, ARCHIVE_FLAG))
        .sort((a, b) => (b.getFlag(MODULE_ID, ARCHIVE_FLAG)?.created ?? 0) - (a.getFlag(MODULE_ID, ARCHIVE_FLAG)?.created ?? 0));
}

export function currentArchive() {
    const id = game.settings.get(MODULE_ID, CURRENT);
    return game.journal.get(id) ?? archives()[0] ?? null;
}

export function sharesIn(archive, kind = null) {
    if (!archive) return [];
    return archive.pages.contents
        .map(page => ({ page, meta: page.getFlag(MODULE_ID, PAGE_FLAG) }))
        .filter(({ meta }) => meta && (!kind || meta.kind === kind))
        .sort((a, b) => (b.meta.time ?? 0) - (a.meta.time ?? 0))
        .map(({ page, meta }) => {
            const image = meta.kind === "image" ? page.text?.content?.match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null : null;
            return {
                uuid: page.uuid,
                kind: meta.kind,
                title: page.name,
                caption: meta.caption ?? "",
                author: game.users.get(meta.author)?.name ?? "someone",
                authorId: meta.author,
                time: meta.time,
                when: new Date(meta.time ?? 0).toLocaleString(),
                image,
                html: page.text?.content ?? "",
                canDelete: game.user.isGM || meta.author === game.user.id
            };
        });
}

async function ensureFolder() {
    const existing = game.folders.find(folder => folder.type === "JournalEntry" && folder.getFlag(MODULE_ID, FOLDER_FLAG));
    if (existing) return existing;
    return Folder.implementation.create({ name: FOLDER_NAME, type: "JournalEntry", color: "#1b3a57", flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } } });
}

async function createArchive(name) {
    const folder = await ensureFolder();
    const archive = await JournalEntry.implementation.create({
        name: String(name ?? "").trim() || `Shared ${new Date().toLocaleDateString()}`,
        folder: folder.id,
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
        flags: { [MODULE_ID]: { [ARCHIVE_FLAG]: { created: Date.now() } } }
    });
    await game.settings.set(MODULE_ID, CURRENT, archive.id);
    return archive;
}

function pageContent({ kind, src, caption, html }) {
    if (kind === "image") return `<p><img src="${esc(src)}"></p>${caption ? `<p>${esc(caption)}</p>` : ""}`;
    // Players can read the archive: never keep a journal page's unrevealed GM secrets.
    return stripSecrets(String(html ?? ""));
}

function findSame(archive, share) {
    const content = pageContent(share);
    return archive.pages.find(page => {
        const meta = page.getFlag(MODULE_ID, PAGE_FLAG);
        if (meta?.kind !== share.kind) return false;
        const html = page.text?.content ?? "";
        if (share.kind === "image") {
            const src = html.match(/<img[^>]+src="([^"]+)"/)?.[1];
            return src === share.src || src === esc(share.src);
        }
        return html === content;
    }) ?? null;
}

async function store(share) {
    if (!["image", "text"].includes(share?.kind)) return;
    if (share.kind === "image" && typeof share.src !== "string") return;
    const archive = currentArchive() ?? await createArchive("Shared");
    const name = share.title || (share.kind === "image" ? "Image" : "Text");
    const same = findSame(archive, share);
    if (same) {
        const meta = same.getFlag(MODULE_ID, PAGE_FLAG);
        const update = { [`flags.${MODULE_ID}.${PAGE_FLAG}.time`]: Date.now() };
        if (share.kind === "image" && share.caption && share.caption !== meta.caption) {
            update[`flags.${MODULE_ID}.${PAGE_FLAG}.caption`] = share.caption;
            update["text.content"] = pageContent(share);
            update.name = `${name} — ${game.users.get(meta.author)?.name ?? "someone"}`;
        }
        await same.update(update);
        return;
    }
    await archive.createEmbeddedDocuments("JournalEntryPage", [{
        name: `${name} — ${game.users.get(share.author)?.name ?? "someone"}`,
        type: "text",
        text: { content: pageContent(share) },
        flags: { [MODULE_ID]: { [PAGE_FLAG]: { kind: share.kind, author: share.author, time: Date.now(), caption: share.caption ?? "" } } }
    }]);
}

async function remove(uuid, userId) {
    const page = fromUuidSync(uuid);
    const meta = page?.getFlag(MODULE_ID, PAGE_FLAG);
    if (!meta) return;
    const user = game.users.get(userId);
    if (!user?.isGM && meta.author !== userId) return;
    await page.delete();
}

/** One write at a time: each checks for an existing folder, archive or page before creating it. */
let queue = Promise.resolve();

function queued(message, userId) {
    queue = queue.then(() => handle(message, userId)).catch(error => console.warn("Azecraft | Share archive", error));
    return queue;
}

function relay(type, data) {
    if (isActiveGM()) return queued({ type, ...data }, game.user.id);
    if (!game.users.activeGM) {
        ui.notifications.warn("Keeping shares needs a GM online; this one was not kept.");
        return null;
    }
    game.socket.emit(SOCKET, { type, ...data });
    return null;
}

/** @param {string} userId  Foundry's sender id, never a field of the message: deleting and new archives are authorized by it */
function handle(message, userId) {
    if (message.type === "shareStore") return store({ ...message.share, author: userId });
    if (message.type === "shareDelete") return remove(message.uuid, userId);
    if (message.type === "shareNewArchive") return game.users.get(userId)?.isGM ? createArchive(message.name) : null;
    return null;
}

export function keepShare(share) {
    return relay("shareStore", { share });
}

export function deleteShare(uuid) {
    return relay("shareDelete", { uuid });
}

export function newArchive(name) {
    if (!game.user.isGM) return null;
    return relay("shareNewArchive", { name });
}

export function setCurrentArchive(id) {
    if (game.user.isGM) return game.settings.set(MODULE_ID, CURRENT, id);
    return null;
}

function refreshWindows() {
    for (const id of ["azecraft-share-image", "azecraft-share-text"]) foundry.applications.instances.get(id)?.render();
}

export function initShareArchive() {
    game.settings.register(MODULE_ID, CURRENT, { scope: "world", config: false, type: String, default: "", onChange: refreshWindows });
    Hooks.once("ready", () => {
        game.socket.on(SOCKET, (message, senderId) => {
            if (!["shareStore", "shareDelete", "shareNewArchive"].includes(message?.type) || !isActiveGM()) return;
            if (game.users.get(senderId)) queued(message, senderId);
        });
    });
    const onPage = page => {
        if (page.parent?.getFlag(MODULE_ID, ARCHIVE_FLAG)) refreshWindows();
    };
    for (const hook of ["createJournalEntryPage", "deleteJournalEntryPage", "updateJournalEntryPage"]) Hooks.on(hook, onPage);
    for (const hook of ["createJournalEntry", "deleteJournalEntry"]) Hooks.on(hook, refreshWindows);
}
