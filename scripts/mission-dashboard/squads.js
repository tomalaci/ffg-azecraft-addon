import { MISSION_PANELS, MODULE_ID, SCHEMA_VERSION, SETTINGS } from "./constants.js";
import { normalizeDashboardConfig, validateDashboardConfig } from "./dashboard-state.js";

const TABS = MISSION_PANELS.map(panel => panel.key);

function cleanId(value) {
    return typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null;
}

export function normalizeSquad(raw, index = 0) {
    const config = normalizeDashboardConfig(raw);
    const revisions = raw?.revisions ?? {};

    return {
        id: cleanId(raw?.id) ?? `squad-${index + 1}`,
        name: (typeof raw?.name === "string" && raw.name.trim().slice(0, 80)) || `Squad ${index + 1}`,
        party: config.party,
        people: config.people,
        ledgers: config.ledgers,
        revisions: Object.fromEntries(TABS.map(tab => [tab, Number.isInteger(revisions[tab]) && revisions[tab] >= 0 ? revisions[tab] : 0]))
    };
}

export function normalizeSquads(raw) {
    const list = Array.isArray(raw?.squads) ? raw.squads : [];
    const seen = new Set();

    return list.map(normalizeSquad).map((squad, index) => {
        while (seen.has(squad.id)) squad.id = `${squad.id}-${index + 1}`;
        seen.add(squad.id);
        return squad;
    });
}

export function pickActiveSquad(squads, activeId) {
    return squads.find(squad => squad.id === activeId) ?? squads[0] ?? null;
}

export function rememberedLedger(choices, squad, tab) {
    const choice = choices?.[squad?.id]?.[tab];
    return choice && choice.revision === squad.revisions[tab] && typeof choice.uuid === "string" ? choice.uuid : null;
}

export function changedLedgerTabs(before, after) {
    return TABS.filter(tab => (before?.ledgers?.[tab] ?? null) !== (after?.ledgers?.[tab] ?? null));
}

export function bumpRevisions(squad, tabs = TABS) {
    return { ...squad, revisions: { ...squad.revisions, ...Object.fromEntries(tabs.map(tab => [tab, (squad.revisions[tab] ?? 0) + 1])) } };
}

export function validateSquads(squads) {
    const errors = [];
    if (!squads.length) errors.push("There must be at least one squad.");

    for (const squad of squads) {
        for (const error of validateDashboardConfig(squad).errors) errors.push(`${squad.name}: ${error}`);
    }

    return errors;
}

export function squadsFingerprint(squads) {
    return JSON.stringify(normalizeSquads({ squads }).map(({ revisions, ...rest }) => rest));
}

export class SquadConflictError extends Error {}

function assertGM() {
    if (!game.user?.isGM) throw new Error("Only a GM can manage squads.");
}

export function readSquads() {
    return normalizeSquads(game.settings.get(MODULE_ID, SETTINGS.squads));
}

export function readActiveSquad() {
    return pickActiveSquad(readSquads(), game.settings.get(MODULE_ID, SETTINGS.activeSquad));
}

async function writeSquads(squads) {
    return game.settings.set(MODULE_ID, SETTINGS.squads, { schemaVersion: SCHEMA_VERSION, squads });
}

export async function saveSquads(squads, { expectedFingerprint = null } = {}) {
    assertGM();

    const stored = readSquads();
    if (expectedFingerprint !== null && squadsFingerprint(stored) !== expectedFingerprint) {
        throw new SquadConflictError("The squads were changed by someone else while you were editing them.");
    }

    const next = normalizeSquads({ squads }).map(squad => {
        const before = stored.find(s => s.id === squad.id);
        const base = before ? { ...squad, revisions: before.revisions } : squad;
        return bumpRevisions(base, before ? changedLedgerTabs(before, squad) : []);
    });

    const errors = validateSquads(next);
    if (errors.length) throw new Error(errors.join(" "));

    await writeSquads(next);

    const activeId = game.settings.get(MODULE_ID, SETTINGS.activeSquad);
    if (!next.some(squad => squad.id === activeId)) await game.settings.set(MODULE_ID, SETTINGS.activeSquad, next[0].id);
}

export async function setActiveSquad(squadId) {
    assertGM();

    const squads = readSquads();
    if (!squads.some(squad => squad.id === squadId)) throw new Error("That squad no longer exists.");

    await writeSquads(squads.map(squad => (squad.id === squadId ? bumpRevisions(squad) : squad)));
    await game.settings.set(MODULE_ID, SETTINGS.activeSquad, squadId);
}

export async function setSquadDefaultLedger(squadId, tab, ledgerUuid) {
    assertGM();
    if (!TABS.includes(tab)) throw new Error(`Unknown mission tab: ${tab}`);

    const squads = readSquads();
    if (!squads.some(squad => squad.id === squadId)) throw new Error("That squad no longer exists.");

    await writeSquads(squads.map(squad => (squad.id === squadId
        ? bumpRevisions({ ...squad, ledgers: { ...squad.ledgers, [tab]: ledgerUuid ?? null } }, [tab])
        : squad)));
}

export async function rememberLedgerChoice(squad, tab, ledgerUuid) {
    const choices = foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTINGS.ledgerChoices) ?? {});
    choices[squad.id] ??= {};

    if (ledgerUuid) choices[squad.id][tab] = { uuid: ledgerUuid, revision: squad.revisions[tab] };
    else delete choices[squad.id][tab];

    await game.settings.set(MODULE_ID, SETTINGS.ledgerChoices, choices);
}

export function newSquadId() {
    return `squad-${foundry.utils.randomID(8)}`;
}

export function defaultSquad(name) {
    return normalizeSquad({ id: newSquadId(), name });
}

export async function ensureSquads() {
    assertGM();
    if (readSquads().length) return;

    const campaign = game.settings.get(MODULE_ID, SETTINGS.campaignDashboard) ?? {};
    const squad = normalizeSquad({ ...campaign, id: newSquadId(), name: "Main Squad" });

    await writeSquads([squad]);
    await game.settings.set(MODULE_ID, SETTINGS.activeSquad, squad.id);
}
