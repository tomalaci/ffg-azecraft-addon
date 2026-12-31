/**
 * Market › Vehicle Maker: anyone can make a vehicle (starwarsffg actor type "vehicle") with its
 * stats, ship weapons (fire arcs, damage, critical rating, range, qualities from the world's item
 * properties, special) and an icon from the icon folders GMs allow. It can start from a world
 * vehicle, and weapons can be copied from world ship weapons. New vehicles go to the Actor folder
 * "Vehicle Maker › <creator's name>", owned by their creator and visible to everyone.
 *
 * Players may not create world Actors, so their requests go over the module socket to the active
 * GM's client (gm-relay.js), which builds the vehicle from the form's plain values
 * (vehicle-maker-core.js; nothing a client sends is used as Actor data directly).
 */

import { ask, queueGM, registerRelay, runsLocally } from "./gm-relay.js";
import { iconRoots, listIcons, propertyItems } from "../item-maker/item-maker.js";
import { isWithinRoots, searchProperties, similarItems } from "../item-maker/item-maker-core.js";
import { resolveArt } from "../default-art/default-art-core.js";
import {
    ARCS,
    CREW_MAX,
    DEFAULT_VEHICLE_IMAGE,
    DEFAULT_WEAPON_IMAGE,
    DESCRIPTION_MAX,
    DURATION_MAX,
    MAX_WEAPONS,
    NAME_MAX,
    SENSOR_RANGES,
    SPECIAL_MAX,
    VEHICLE_RANGES,
    buildVehicleData,
    draftFromVehicle,
    emptyVehicleDraft,
    emptyWeapon,
    hasSideZones,
    normalizeVehicleDraft,
    priceHintText,
    validateVehicleDraft,
    weaponFromItem
} from "./vehicle-maker-core.js";

const MODULE_ID = "ffg-azecraft-addon";
const FOLDER_FLAG = "vehicleMakerFolder";
const ACTOR_FLAG = "vehicleMaker";
/** Ids of folders and single documents (market-browse.js). */
const HIDDEN_SETTING = "marketHiddenFolders";
const DEFAULT_ART_SETTING = "defaultActorArt";
/** Icons shown at once in a folder (the filter narrows the rest). */
const ICON_LIMIT = 200;

const ARC_LABELS = { fore: "Fore", aft: "Aft", port: "Port", starboard: "Starboard", dorsal: "Dorsal", ventral: "Ventral" };

/**
 * This client's form and view state, kept across renders and while the window is closed (until the
 * vehicle is created or the form cleared).
 */
const state = {
    draft: null,
    busy: "",
    picker: { open: false, root: null, path: null, dirs: [], files: [], filter: "", loading: false, error: "" },
    listings: new Map(),
    /** The quality search being typed: the weapon row and its text. */
    qualitySearch: { index: -1, text: "" }
};

/* -------------------------------------------- */
/*  Lists                                       */
/* -------------------------------------------- */

/** The world's vehicle weapon ranges (they depend on the system's range band setting), as {value, label}. */
function rangeOptions() {
    const ranges = Object.values(CONFIG.FFG?.vehicle_ranges ?? {});
    if (!ranges.length) return VEHICLE_RANGES.map(value => ({ value, label: value }));
    return ranges.map(r => ({ value: r.value, label: game.i18n.localize(r.label ?? r.value) }));
}

function sensorOptions() {
    const ranges = CONFIG.FFG?.sensor_ranges ?? {};
    return SENSOR_RANGES.map(value => ({ value, label: game.i18n.localize(ranges[value]?.label ?? value) }));
}

function ranges() {
    return rangeOptions().map(r => r.value);
}

function normalize(raw) {
    return normalizeVehicleDraft(raw, { ranges: ranges() });
}

function draft() {
    state.draft ??= emptyVehicleDraft({ ranges: ranges() });
    return state.draft;
}

function setDraft(value) {
    state.draft = normalize(value);
}

/** Whether a document sits in a Market folder the GMs hide from players (players only). */
function hiddenFromMe(doc) {
    if (game.user.isGM) return false;
    const stored = game.settings.get(MODULE_ID, HIDDEN_SETTING);
    const hidden = new Set(Array.isArray(stored) ? stored : []);
    if (hidden.has(doc.id) || hidden.has(doc.parent?.id)) return true;
    for (let f = doc.folder ?? doc.parent?.folder; f; f = f.folder) if (hidden.has(f.id)) return true;
    return false;
}

/** World vehicles to start from (every one, as Foundry sends them all; only their stats are copied). */
function worldVehicles() {
    return game.actors.filter(actor => actor.type === "vehicle" && !hiddenFromMe(actor)).sort((a, b) => a.name.localeCompare(b.name));
}

/** World ship weapons, then the ones on world vehicles (one per name), to copy into a weapon row. */
function worldWeapons() {
    const seen = new Set();
    const pick = item => {
        const key = item.name.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    };
    const byName = (a, b) => a.name.localeCompare(b.name);
    const items = game.items.filter(item => item.type === "shipweapon" && !hiddenFromMe(item)).sort(byName).filter(pick);
    const embedded = worldVehicles().flatMap(actor => actor.items.filter(item => item.type === "shipweapon")).sort(byName).filter(pick);
    return { items, embedded };
}

function qualityList() {
    return propertyItems().map(item => ({ id: item.id, name: item.name }));
}

function plainText(html) {
    return String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\[[A-Z]{2}\]/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * What a vehicle without a chosen icon looks like: the default actor art (default-art.js swaps the
 * system's placeholder for it when the vehicle is created).
 */
function defaultPreview() {
    try {
        return resolveArt(game.settings.get(MODULE_ID, DEFAULT_ART_SETTING), "vehicle")?.art || DEFAULT_VEHICLE_IMAGE;
    } catch {
        return DEFAULT_VEHICLE_IMAGE;
    }
}

function priceHint(silhouette) {
    const vehicles = game.actors.filter(actor => actor.type === "vehicle" && !hiddenFromMe(actor))
        .map(actor => ({ silhouette: Number(actor.system?.stats?.silhouette?.value), cost: Number(actor.system?.stats?.cost?.value) }));
    return priceHintText(silhouette, vehicles);
}

/* -------------------------------------------- */
/*  Creating (GM side)                          */
/* -------------------------------------------- */

const folderOf = path => String(path ?? "").split("/").slice(0, -1).join("/");

/** The "Vehicle Maker" Actor folder and the creator's folder in it (GM). */
async function makerFolder(user) {
    let root = game.folders.find(f => f.type === "Actor" && f.getFlag(MODULE_ID, FOLDER_FLAG) === "root");
    root ??= await Folder.implementation.create({ name: "Vehicle Maker", type: "Actor", color: "#1b3a57", sorting: "a", flags: { [MODULE_ID]: { [FOLDER_FLAG]: "root" } } });
    // Found by its flag, wherever a GM moved it.
    const mine = game.folders.find(f => f.type === "Actor" && f.getFlag(MODULE_ID, FOLDER_FLAG) === user.id);
    return mine ?? Folder.implementation.create({ name: user.name, type: "Actor", folder: root.id, sorting: "a", flags: { [MODULE_ID]: { [FOLDER_FLAG]: user.id } } });
}

/**
 * The vehicle's image: from the allowed icon folders, the system's default, or the image of the
 * world vehicle the form started from. Anything else gives the default.
 */
function vehicleImage(draft) {
    const img = draft.img;
    if (!img || img === DEFAULT_VEHICLE_IMAGE) return DEFAULT_VEHICLE_IMAGE;
    if (isWithinRoots(folderOf(img), iconRoots())) return img;
    const from = draft.from ? game.actors.get(draft.from) : null;
    return from?.type === "vehicle" && from.img === img ? img : DEFAULT_VEHICLE_IMAGE;
}

/** A weapon row's image: the one of the world ship weapon it was copied from, else the default. */
function weaponImage(weapon) {
    if (!weapon.source) return DEFAULT_WEAPON_IMAGE;
    const source = fromUuidSync(weapon.source);
    return source?.documentName === "Item" && source.type === "shipweapon" && source.img ? source.img : DEFAULT_WEAPON_IMAGE;
}

/** Create a vehicle for `user` from a draft (GM side). Returns the new Actor. */
async function createFor(rawDraft, user) {
    const draft = normalize(rawDraft);
    const errors = validateVehicleDraft(draft);
    if (errors.length) throw new Error(errors.join(" "));

    const wanted = new Set(draft.weapons.flatMap(w => w.qualities.map(q => q.id)));
    const qualityItems = new Map(propertyItems().filter(item => wanted.has(item.id)).map(item => [item.id, item.toObject()]));
    const folder = await makerFolder(user);
    const data = buildVehicleData(draft, {
        newId: () => foundry.utils.randomID(),
        folder: folder.id,
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER, [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
        qualityItems,
        img: vehicleImage(draft),
        weaponImages: draft.weapons.map(weaponImage),
        flags: { [MODULE_ID]: { [ACTOR_FLAG]: { createdBy: user.id, createdAt: new Date().toISOString() } } }
    });
    return Actor.implementation.create(data);
}

/**
 * Create a vehicle from a draft: on the active GM's client (queued), else through it.
 * @returns {Promise<Actor|null>}
 */
export async function createVehicle(draftData) {
    if (runsLocally()) return queueGM(() => createFor(draftData, game.user));
    // Other GMs go through the active GM too, so two GMs never create the same folder at once.
    const { uuid } = await ask("vehicleMakerCreate", { draft: draftData });
    return fromUuid(uuid);
}

/* -------------------------------------------- */
/*  View                                        */
/* -------------------------------------------- */

/** Show a folder's icons: at once when listed before, otherwise when the listing arrives. */
async function loadIcons(app, path) {
    const picker = state.picker;
    picker.error = "";
    const cached = state.listings.get(path);
    if (cached) {
        Object.assign(picker, { dirs: cached.dirs, files: cached.files, loading: false });
        return;
    }
    picker.loading = true;
    try {
        const listing = await listIcons(path);
        state.listings.set(path, listing);
        if (picker.path !== path) return;
        Object.assign(picker, { dirs: listing.dirs, files: listing.files });
    } catch (error) {
        if (picker.path !== path) return;
        Object.assign(picker, { dirs: [], files: [], error: error.message || "Could not list this folder." });
    } finally {
        if (picker.path === path) {
            picker.loading = false;
            if (app.rendered && app.view === "vehicle") app.render({ parts: ["body"] });
        }
    }
}

function openFolder(app, path, isRoot = false) {
    const picker = state.picker;
    if (isRoot) picker.root = path;
    Object.assign(picker, { path, filter: "", dirs: [], files: [] });
    loadIcons(app, path);
    app.render({ parts: ["body"] });
}

function pickerContext(app, img, isDefault) {
    const picker = state.picker;
    const roots = iconRoots();
    if (picker.open && (!picker.root || !roots.includes(picker.root))) {
        picker.root = roots[0] ?? null;
        picker.path = picker.root;
        if (picker.root) loadIcons(app, picker.root);
    }
    const filter = picker.filter.trim().toLowerCase();
    const files = picker.files.filter(path => !filter || path.toLowerCase().split("/").pop().includes(filter));
    const rootParts = (picker.root ?? "").split("/").length;
    const parts = (picker.path ?? "").split("/");
    return {
        ...picker,
        roots,
        crumbs: picker.root ? parts.slice(rootParts - 1).map((name, index) => ({ name: index === 0 ? picker.root : name, path: parts.slice(0, rootParts + index).join("/") })) : [],
        dirs: picker.dirs.map(path => ({ path, name: decodeURIComponent(path.split("/").pop()) })),
        files: files.slice(0, ICON_LIMIT).map(path => ({ path, name: decodeURIComponent(path.split("/").pop()), selected: path === img })),
        more: Math.max(0, files.length - ICON_LIMIT),
        isDefault
    };
}

export async function vehicleContext(app) {
    const current = draft();
    const props = new Map(propertyItems().map(item => [item.id, item]));
    const rangeList = rangeOptions();
    const isDefault = !current.img || current.img === DEFAULT_VEHICLE_IMAGE;
    const img = isDefault ? defaultPreview() : current.img;
    const weapons = worldWeapons();
    const vehicles = worldVehicles();
    return {
        appId: app.id,
        draft: current,
        img,
        picker: pickerContext(app, img, isDefault),
        sides: hasSideZones(current.silhouette),
        sensorRanges: sensorOptions(),
        priceHint: priceHint(current.silhouette),
        startFrom: vehicles.map(actor => ({ id: actor.id, name: actor.name, selected: actor.id === current.from })),
        worldWeapons: weapons.items.map(item => ({ uuid: item.uuid, name: item.name })),
        vehicleWeapons: weapons.embedded.map(item => ({ uuid: item.uuid, name: item.name, vehicle: item.parent?.name ?? "" })),
        canAddWeapon: current.weapons.length < MAX_WEAPONS,
        maxWeapons: MAX_WEAPONS,
        weapons: current.weapons.map((weapon, index) => ({
            ...weapon,
            index,
            number: index + 1,
            arcs: ARCS.map(arc => ({ arc, label: ARC_LABELS[arc], on: weapon.arcs[arc] })),
            ranges: rangeList.map(r => ({ ...r, selected: r.value === weapon.range })),
            qualities: weapon.qualities.map(q => {
                const item = props.get(q.id);
                return { ...q, name: item?.name ?? "Missing quality", tooltip: plainText(item?.system?.description).slice(0, 300) };
            })
        })),
        limits: { name: NAME_MAX, description: DESCRIPTION_MAX, special: SPECIAL_MAX, crew: CREW_MAX, duration: DURATION_MAX },
        userName: game.user.name,
        busy: state.busy
    };
}

/** Similarly named vehicles the user can see, under the name field. */
function showSimilar(root) {
    const box = root.querySelector("[data-azvm-similar]");
    if (!box) return;
    const visible = game.actors.filter(actor => actor.type === "vehicle" && actor.testUserPermission(game.user, "LIMITED"))
        .map(actor => ({ id: actor.id, uuid: actor.uuid, name: actor.name, img: actor.img, folder: actor.folder?.name ?? "" }));
    const found = similarItems(draft().name, visible);
    const escape = foundry.utils.escapeHTML;
    box.hidden = !found.length;
    box.querySelector("[data-azvm-similar-list]").innerHTML = found.map(actor => `<li>
        <button type="button" data-action="vehicleOpen" data-uuid="${escape(actor.uuid)}" data-tooltip="Open ${escape(actor.name)}">
            <img src="${escape(actor.img || DEFAULT_VEHICLE_IMAGE)}" alt=""> <span class="azim-similar-name">${escape(actor.name)}</span>
            ${actor.folder ? `<span class="azim-muted">${escape(actor.folder)}</span>` : ""}
        </button></li>`).join("");
}

function showQualityResults(root, index, query) {
    const list = root.querySelector(`[data-azvm-quality-results="${index}"]`);
    if (!list) return;
    const weapon = draft().weapons[index];
    const chosen = new Set(weapon?.qualities.map(q => q.id) ?? []);
    const found = query.trim() ? searchProperties(query, propertyItems().filter(item => !chosen.has(item.id))) : [];
    const escape = foundry.utils.escapeHTML;
    list.hidden = !found.length;
    list.innerHTML = found.map(item => `<li><button type="button" data-action="vehicleAddQuality" data-index="${index}" data-id="${escape(item.id)}" data-tooltip="${escape(plainText(item.system?.description).slice(0, 300))}">
        <i class="fa-solid fa-plus" inert></i> ${escape(item.name)}</button></li>`).join("");
}

/** Read one field into the draft (no re-render, so focus and caret stay). */
function readField(app, root, input) {
    const value = input.type === "checkbox" ? input.checked : input.value;
    const index = input.dataset.azvmWeapon;
    const current = draft();
    if (index !== undefined) {
        const field = input.dataset.field;
        if (!field) return;
        const weapons = current.weapons.map((w, i) => (String(i) === index ? { ...w, [field]: value } : w));
        const next = normalize({ ...current, weapons });
        // Keep exactly what is typed in text fields.
        if (input.type === "text") next.weapons[Number(index)][field] = String(value).slice(0, input.maxLength > 0 ? input.maxLength : undefined);
        state.draft = next;
        return;
    }
    if (input.dataset.azvmRank) {
        const [w, id] = input.dataset.azvmRank.split(":");
        const weapons = current.weapons.map((weapon, i) => (String(i) === w ? { ...weapon, qualities: weapon.qualities.map(q => (q.id === id ? { ...q, rank: value } : q)) } : weapon));
        setDraft({ ...current, weapons });
        return;
    }
    const name = input.name;
    if (!name || !Object.hasOwn(current, name)) return;
    const next = normalize({ ...current, [name]: value });
    if (input.type === "text" || input.tagName === "TEXTAREA") next[name] = String(value).slice(0, input.maxLength > 0 ? input.maxLength : undefined);
    state.draft = next;
    if (name === "name") showSimilar(root);
    if (name === "silhouette") {
        const hint = root.querySelector("[data-azvm-price-hint]");
        if (hint) hint.textContent = priceHint(next.silhouette);
    }
}

export function bindVehicleMaker(app, root) {
    const form = root.querySelector(".azvm-form");
    if (!form) return;
    form.addEventListener("input", event => {
        if (event.target.matches("[data-azvm-quality-search], [data-azvm-icon-filter]")) return;
        readField(app, root, event.target);
    });
    form.addEventListener("change", event => {
        const target = event.target;
        if (target.matches("[data-azvm-quality-search], [data-azvm-icon-filter]")) return;
        if (target.matches("[data-azvm-start]")) return startFrom(app, target.value);
        if (target.matches("[data-azvm-world-weapon]")) return addWorldWeapon(app, target.value);
        if (target.matches("[data-azvm-root]")) return openFolder(app, target.value, true);
        readField(app, root, target);
        // Port and starboard defence come and go with the silhouette.
        if (target.name === "silhouette") app.render({ parts: ["body"] });
    });
    form.addEventListener("submit", event => event.preventDefault());

    for (const search of root.querySelectorAll("[data-azvm-quality-search]")) {
        const index = Number(search.dataset.azvmQualitySearch);
        // The search keeps its text, results and focus across re-renders (e.g. an icon listing arriving).
        if (state.qualitySearch.index === index && state.qualitySearch.text) {
            search.value = state.qualitySearch.text;
            showQualityResults(root, index, search.value);
        }
        search.addEventListener("input", () => {
            state.qualitySearch = { index, text: search.value };
            showQualityResults(root, index, search.value);
        });
        search.addEventListener("keydown", event => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            root.querySelector(`[data-azvm-quality-results="${index}"] [data-action=vehicleAddQuality]`)?.click();
        });
    }

    root.querySelector("[data-azvm-icon-filter]")?.addEventListener("input", foundry.utils.debounce(event => {
        state.picker.filter = event.target.value;
        app.render({ parts: ["body"] }).then(() => {
            const input = app.element.querySelector("[data-azvm-icon-filter]");
            input?.focus();
            input?.setSelectionRange(input.value.length, input.value.length);
        });
    }, 250));
    showSimilar(root);
}

/** Fill the form from a world vehicle (its name only when none is typed). */
function startFrom(app, id) {
    const actor = id ? game.actors.get(id) : null;
    if (!actor) return;
    const current = draft();
    const next = draftFromVehicle(actor.toObject(), { qualities: qualityList(), ranges: ranges(), id: actor.id });
    if (current.name) next.name = current.name;
    state.draft = next;
    const missing = actor.items.filter(item => item.type === "shipweapon").flatMap(item => weaponFromItem(item.toObject(), { qualities: qualityList() }).missing);
    if (missing.length) ui.notifications.warn(`Not among the world's item properties, so left out: ${[...new Set(missing)].join(", ")}.`);
    if (actor.items.filter(item => item.type === "shipweapon").length > MAX_WEAPONS) ui.notifications.warn(`Only the first ${MAX_WEAPONS} weapons were copied.`);
    app.render({ parts: ["body"] });
}

function addWorldWeapon(app, uuid) {
    const item = uuid ? fromUuidSync(uuid) : null;
    const current = draft();
    if (!item || item.type !== "shipweapon" || current.weapons.length >= MAX_WEAPONS) return;
    const { weapon, missing } = weaponFromItem(item.toObject(), { qualities: qualityList(), ranges: ranges(), source: item.uuid });
    if (missing.length) ui.notifications.warn(`Not among the world's item properties, so left out: ${missing.join(", ")}.`);
    setDraft({ ...current, weapons: [...current.weapons, weapon] });
    app.render({ parts: ["body"] });
}

function updateWeapon(index, change) {
    const current = draft();
    setDraft({ ...current, weapons: current.weapons.map((w, i) => (i === index ? change(w) : w)) });
}

/* -------------------------------------------- */
/*  Actions (this = the Market window)          */
/* -------------------------------------------- */

export const VEHICLE_ACTIONS = {
    vehicleTogglePicker() {
        state.picker.open = !state.picker.open;
        this.render({ parts: ["body"] });
    },
    vehiclePickIcon(event, target) {
        setDraft({ ...draft(), img: target.dataset.path });
        this.render({ parts: ["body"] });
    },
    vehicleDefaultIcon() {
        setDraft({ ...draft(), img: "" });
        this.render({ parts: ["body"] });
    },
    vehicleOpenFolder(event, target) {
        openFolder(this, target.dataset.path);
    },
    vehicleAddWeapon() {
        const current = draft();
        if (current.weapons.length >= MAX_WEAPONS) return;
        setDraft({ ...current, weapons: [...current.weapons, emptyWeapon(ranges())] });
        const index = current.weapons.length;
        this.render({ parts: ["body"] }).then(() => this.element.querySelector(`[data-azvm-weapon="${index}"][data-field=name]`)?.focus());
    },
    vehicleRemoveWeapon(event, target) {
        const index = Number(target.dataset.index);
        const current = draft();
        setDraft({ ...current, weapons: current.weapons.filter((_, i) => i !== index) });
        state.qualitySearch = { index: -1, text: "" };
        this.render({ parts: ["body"] });
    },
    vehicleToggleArc(event, target) {
        const arc = target.dataset.arc;
        updateWeapon(Number(target.dataset.index), w => ({ ...w, arcs: { ...w.arcs, [arc]: !w.arcs[arc] } }));
        this.render({ parts: ["body"] });
    },
    vehicleAddQuality(event, target) {
        const index = Number(target.dataset.index);
        const id = target.dataset.id;
        updateWeapon(index, w => (w.qualities.some(q => q.id === id) ? w : { ...w, qualities: [...w.qualities, { id, rank: 1 }] }));
        state.qualitySearch = { index: -1, text: "" };
        this.render({ parts: ["body"] }).then(() => this.element.querySelector(`[data-azvm-quality-search="${index}"]`)?.focus());
    },
    vehicleRemoveQuality(event, target) {
        const id = target.dataset.id;
        updateWeapon(Number(target.dataset.index), w => ({ ...w, qualities: w.qualities.filter(q => q.id !== id) }));
        this.render({ parts: ["body"] });
    },
    async vehicleOpen(event, target) {
        const doc = await fromUuid(target.dataset.uuid);
        doc?.sheet?.render(true);
    },
    vehicleReset() {
        state.draft = emptyVehicleDraft({ ranges: ranges() });
        state.qualitySearch = { index: -1, text: "" };
        this.render({ parts: ["body"] });
    },
    async vehicleCreate() {
        if (state.busy) return;
        const current = normalize(draft());
        const errors = validateVehicleDraft(current);
        if (errors.length) {
            ui.notifications.warn(errors.join(" "));
            this.element.querySelector(".azvm-form input[name=name]")?.focus();
            return;
        }
        state.busy = "Creating…";
        this.render({ parts: ["body"] });
        try {
            const actor = await createVehicle(current);
            ui.notifications.info(`Created ${actor?.name ?? current.name} in Vehicle Maker › ${game.user.name}.`);
            actor?.sheet?.render(true);
            state.draft = emptyVehicleDraft({ ranges: ranges() });
            state.qualitySearch = { index: -1, text: "" };
        } catch (error) {
            ui.notifications.error(error.message || "The vehicle could not be created.");
        } finally {
            state.busy = "";
            if (this.rendered) this.render({ parts: ["body"] });
        }
    }
};

/* -------------------------------------------- */
/*  Setup                                       */
/* -------------------------------------------- */

export function initVehicleMaker(App) {
    registerRelay("vehicleMakerCreate", (message, user) => queueGM(() => createFor(message.draft ?? {}, user)).then(actor => ({ uuid: actor.uuid })));
    // Folder listings are fetched again when the window reopens, so new icons show up.
    Hooks.on("closeApplicationV2", app => {
        if (app instanceof App) state.listings.clear();
    });
}
