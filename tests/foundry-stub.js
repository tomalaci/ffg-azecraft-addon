import { LEVELS } from "./fixtures.js";

export const MODULE_ID = "ffg-azecraft-addon";

const isObject = value => Object.prototype.toString.call(value) === "[object Object]";

function expand(changes) {
    const result = {};
    for (const [path, value] of Object.entries(changes)) {
        const keys = path.split(".");
        const last = keys.pop();
        const parent = keys.reduce((node, key) => (node[key] ??= {}), result);
        const clean = isObject(value) ? expand(value) : value;
        parent[last] = isObject(parent[last]) && isObject(clean) ? merge(parent[last], clean) : clean;
    }
    return result;
}

function merge(target, changes) {
    for (const [key, value] of Object.entries(changes)) {
        if (key.startsWith("-=")) delete target[key.slice(2)];
        else if (isObject(value) && isObject(target[key])) merge(target[key], value);
        else target[key] = value;
    }
    return target;
}

export class Collection extends Map {
    static of(documents) {
        return new this(documents.map(doc => [doc.id, doc]));
    }

    get contents() { return [...this.values()]; }
    [Symbol.iterator]() { return this.values(); }
    filter(test) { return this.contents.filter(test); }
    find(test) { return this.contents.find(test); }
    map(change) { return this.contents.map(change); }
    some(test) { return this.contents.some(test); }
}

let nextId = 0;
const newId = () => `id${++nextId}`;
const COLLECTIONS = { Item: "items", ActiveEffect: "effects", JournalEntryPage: "pages" };
const WORLD = { Actor: "actors", Item: "items", Folder: "folders", JournalEntry: "journal" };
const LATER = () => new Promise(resolve => setTimeout(resolve, 1));

export function makeDocument(documentName, data = {}, parent = null) {
    const { items = [], effects = [], pages = [], ...rest } = structuredClone(data);
    const id = rest._id ?? rest.id ?? newId();
    const doc = { flags: {}, system: {}, ownership: {}, ...rest, _id: id, id, documentName, parent, pack: null };
    doc.uuid = `${parent ? `${parent.uuid}.` : ""}${documentName}.${id}`;
    doc._source = doc;
    doc.statuses = new Set(data.statuses ?? []);
    doc.items = Collection.of(items.map(item => makeDocument("Item", item, doc)));
    doc.effects = Collection.of(effects.map(effect => makeDocument("ActiveEffect", effect, doc)));
    doc.pages = Collection.of(pages.map(page => makeDocument("JournalEntryPage", page, doc)));
    doc.getFlag = (scope, key) => doc.flags[scope]?.[key];
    doc.testUserPermission = (user, level) => user.isGM || (doc.ownership[user.id] ?? doc.ownership.default ?? 0) >= (LEVELS[level] ?? level);
    doc.toObject = () => structuredClone({
        ...Object.fromEntries(Object.keys(rest).map(key => [key, doc[key]])),
        _id: id, flags: doc.flags, system: doc.system, ownership: doc.ownership,
        items: doc.items.map(item => item.toObject()), effects: doc.effects.map(effect => effect.toObject())
    });
    doc.update = async changes => {
        await LATER();
        return merge(doc, expand(changes));
    };
    doc.delete = async () => {
        await LATER();
        (parent ? parent[COLLECTIONS[documentName]] : game[WORLD[documentName]]).delete(id);
    };
    doc.createEmbeddedDocuments = async (name, list) => {
        await LATER();
        return list.map(entry => {
            const child = makeDocument(name, { ...entry, _id: undefined }, doc);
            doc[COLLECTIONS[name]].set(child.id, child);
            return child;
        });
    };
    doc.deleteEmbeddedDocuments = async (name, ids) => {
        await LATER();
        for (const childId of ids) doc[COLLECTIONS[name]].delete(childId);
    };
    return doc;
}

function documentClass(documentName) {
    const create = async data => {
        await LATER();
        const doc = makeDocument(documentName, { ...data, _id: undefined });
        doc.folder = game.folders.get(data.folder) ?? null;
        game[WORLD[documentName]].set(doc.id, doc);
        return doc;
    };
    return { create, implementation: { create } };
}

const gm = { id: "gm", name: "GM", isGM: true };
const player = { id: "player", name: "Player", isGM: false };
const other = { id: "other", name: "Other", isGM: false };
export const USERS = { gm, player, other };

const hooks = {};
const listeners = [];
let current;

class ApplicationV2 {
    static DEFAULT_OPTIONS = {};
    constructor(options) { this.options = options; }
    async render() { current.rendered = this; }
    async _onRender() {}
}
const api = { ApplicationV2, HandlebarsApplicationMixin: Base => class extends Base {}, DialogV2: {} };

/**
 * The globals that the addon's modules use, for one client. Call it before importing modules that need them, and
 * again for a fresh world: hooks, socket listeners and the application classes stay.
 */
export function stubFoundry({ as = gm, settings = {}, actors = [], items = [], journal = [], folders = [] } = {}) {
    console.warn = () => {};
    const world = { sent: [], chat: [], warnings: [], settings: { ...settings } };

    const users = Collection.of(Object.values(USERS).map(user => ({ ...user, active: true, isSelf: user.id === as.id })));
    users.activeGM = users.get(gm.id);

    globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: LEVELS };
    globalThis.CONFIG = { statusEffects: [], specialStatusEffects: { DEFEATED: "dead" }, Item: { sheetClasses: {} } };
    globalThis.game = {
        user: users.get(as.id),
        users,
        actors: Collection.of(actors.map(data => makeDocument("Actor", data))),
        items: Collection.of(items.map(data => makeDocument("Item", data))),
        journal: Collection.of(journal.map(data => makeDocument("JournalEntry", data))),
        folders: Collection.of(folders.map(data => makeDocument("Folder", data))),
        scenes: new Collection(),
        modules: new Map(),
        i18n: { localize: key => key },
        socket: {
            on: (_name, listener) => listeners.push(listener),
            emit: (_name, message, options) => world.sent.push({ ...message, ...(options ? { to: options.recipients } : {}) })
        },
        settings: {
            register: (_scope, key, { default: value }) => { world.settings[key] ??= value; },
            get: (_scope, key) => structuredClone(world.settings[key]),
            set: async (_scope, key, value) => {
                await LATER();
                await world.beforeSave?.(key, value);
                world.settings[key] = structuredClone(value);
            }
        }
    };
    globalThis.ui = { notifications: { info() {}, warn: text => world.warnings.push(text), error: text => world.warnings.push(text) } };
    const on = (name, listener) => (hooks[name] ??= []).push(listener);
    globalThis.Hooks = { on, once: on, callAll() {} };
    globalThis.fromUuidSync = uuid => {
        const [type, id, childType, childId] = String(uuid).split(".");
        const doc = game[WORLD[type]]?.get(id);
        return (childType ? doc?.[COLLECTIONS[childType]]?.get(childId) : doc) ?? null;
    };
    globalThis.fromUuid = async uuid => fromUuidSync(uuid);
    for (const name of [...Object.keys(WORLD), "JournalEntryPage"]) globalThis[name] = documentClass(name);
    const createMessage = async data => { world.chat.push(data); };
    globalThis.ChatMessage = { create: createMessage, implementation: { create: createMessage }, getWhisperRecipients: () => [users.get(gm.id)], getSpeaker: () => ({}) };

    current = world;
    globalThis.foundry = {
        utils: {
            randomID: newId,
            escapeHTML: text => String(text).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`),
            deepClone: structuredClone,
            mergeObject: (target, changes) => merge(target, expand(changes)),
            hasProperty: (object, path) => path.split(".").reduce((node, key) => node?.[key], object) !== undefined,
            debounce: task => task,
            fromUuidSync: (...args) => globalThis.fromUuidSync(...args),
            cleanHTML: html => html
        },
        applications: {
            api,
            apps: {
                FilePicker: { implementation: {} },
                ImagePopout: class { constructor(options) { world.shown = options; } render() {} }
            },
            handlebars: { loadTemplates() {} },
            instances: new Map(),
            ux: { TextEditor: { implementation: { enrichHTML: async html => html } } }
        }
    };

    world.fire = (name, ...args) => Promise.all((hooks[name] ?? []).map(listener => listener(...args)));
    world.receive = (message, sender) => { for (const listener of listeners) listener(message, sender.id); };
    world.settled = () => new Promise(resolve => setTimeout(resolve, 60));
    world.ask = async (message, sender) => {
        const requestId = newId();
        world.receive({ ...message, requestId }, sender);
        await world.settled();
        return world.sent.find(sent => sent.requestId === requestId);
    };
    return world;
}
