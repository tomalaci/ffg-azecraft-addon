export const DICE_FIELDS = [
    { key: "boost", label: "Boost", code: "BO" },
    { key: "setback", label: "Setback", code: "SE" },
    { key: "remsetback", label: "Remove Setback", code: "SE", remove: true },
    { key: "upgrades", label: "Upgrade ability", code: "PR" },
    { key: "success", label: "Success", code: "SU" },
    { key: "advantage", label: "Advantage", code: "AD" },
    { key: "failure", label: "Failure", code: "FA" },
    { key: "threat", label: "Threat", code: "TH" }
];

export const DURATIONS = [
    { id: "permanent", label: "Until removed" },
    { id: "once", label: "Next check" },
    { id: "combat", label: "This combat" }
];

export const SCOPES = [
    { id: "all", label: "All checks" },
    { id: "combat", label: "Combat checks" },
    { id: "powers", label: "Biotics and Tech" },
    { id: "skills", label: "Chosen skills" }
];

const int = value => Math.max(0, Math.min(9, Math.trunc(Number(value) || 0)));

export function imagePath(value) {
    if (typeof value !== "string" || value.length > 500 || value.trim() !== value) return null;
    return /^[^<>"\n\r\t]+\.(apng|avif|bmp|gif|jpe?g|png|svg|tiff?|webp)(\?[^<>"\s]*)?$/i.test(value) ? value : null;
}

export function normalizeSpec(raw = {}) {
    const dice = {};
    for (const field of DICE_FIELDS) {
        const count = int(raw.dice?.[field.key]);
        if (count) dice[field.key] = count;
    }
    const scope = SCOPES.some(s => s.id === raw.scope) ? raw.scope : "all";
    const skills = scope === "skills" ? [...new Set((Array.isArray(raw.skills) ? raw.skills : []).filter(s => typeof s === "string" && s))] : [];
    const duration = DURATIONS.some(d => d.id === raw.duration) ? raw.duration : "permanent";
    const name = String(raw.name ?? "").trim().slice(0, 60);
    return { name, dice, scope, skills, duration };
}

export function targetSkills(spec, skills) {
    if (spec.scope === "skills") return skills.filter(s => spec.skills.includes(s.key)).map(s => s.key);
    if (spec.scope === "combat") return skills.filter(s => /combat/i.test(s.type)).map(s => s.key);
    if (spec.scope === "powers") return skills.filter(s => /powers/i.test(s.type)).map(s => s.key);
    return skills.map(s => s.key);
}

const ADD_MODE = 2;

export function effectChanges(spec, skills) {
    const changes = [];
    for (const skill of targetSkills(spec, skills)) {
        for (const [key, count] of Object.entries(spec.dice)) {
            changes.push({ key: `system.skills.${skill}.${key}`, mode: ADD_MODE, value: String(count) });
        }
    }
    return changes;
}

export function describeSpec(spec, skillLabels = {}) {
    const dice = DICE_FIELDS.filter(f => spec.dice[f.key])
        .map(f => (f.remove ? `−${spec.dice[f.key]} Setback` : f.key === "upgrades" ? `${spec.dice[f.key]}× upgrade` : `+${spec.dice[f.key]} ${f.label}`));
    const scope = spec.scope === "skills"
        ? (spec.skills.map(s => skillLabels[s] ?? s).join(", ") || "no skills")
        : SCOPES.find(s => s.id === spec.scope).label.toLowerCase();
    const duration = DURATIONS.find(d => d.id === spec.duration).label.toLowerCase();
    return `${dice.length ? dice.join(", ") : "no dice"} on ${scope} · ${duration}`;
}

// The system deletes every "once" effect after any roll, whatever its skill; nextCheckUsedBy handles the others.
export function systemDuration(spec) {
    if (spec.duration === "once") return spec.scope === "all" ? "once" : undefined;
    return spec.duration === "permanent" ? undefined : spec.duration;
}

// The system's roll builder knows only a skill name: the key, the stored label or the translated label.
export function rolledSkillKey(names, skills) {
    const wanted = names.filter(name => typeof name === "string" && name);
    return skills.find(s => wanted.includes(s.key))?.key
        ?? skills.find(s => wanted.includes(s.label) || (s.rawLabel && wanted.includes(s.rawLabel)))?.key
        ?? null;
}

export function nextCheckUsedBy(effect, skillKey, moduleId) {
    const spec = effect.flags?.[moduleId]?.[EFFECT_FLAG]?.spec;
    if (!skillKey || spec?.duration !== "once" || spec.scope === "all" || effect.system?.duration === "once") return false;
    return (effect.changes ?? []).some(change => String(change.key).startsWith(`system.skills.${skillKey}.`));
}

export const EFFECT_FLAG = "quickEffect";

export function effectChips(effects, moduleId) {
    const chips = [];
    for (const effect of effects ?? []) {
        if (effect.disabled) continue;
        const quick = effect.flags?.[moduleId]?.[EFFECT_FLAG];
        const statuses = [...(effect.statuses ?? [])];
        if (!quick && !statuses.length) continue;
        const spec = quick?.spec ? normalizeSpec(quick.spec) : null;
        const duration = effect.system?.duration;
        chips.push({
            id: effect.id,
            name: effect.name,
            img: effect.img,
            group: quick?.group ?? null,
            condition: quick?.condition ?? null,
            tooltip: spec ? `${effect.name}: ${describeSpec(spec)}` : `${effect.name}${duration === "once" ? " (next check)" : duration === "combat" ? " (this combat)" : ""}`
        });
    }
    return chips;
}

export function squadGroups(cardChips) {
    const groups = new Map();
    for (const chips of cardChips) {
        for (const chip of chips) {
            if (!chip.group || chip.condition) continue;
            const entry = groups.get(chip.group) ?? { group: chip.group, name: chip.name, img: chip.img, tooltip: chip.tooltip, count: 0 };
            entry.count++;
            groups.set(chip.group, entry);
        }
    }
    return [...groups.values()];
}

const cleanId = value => (typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null);

export function normalizeCondition(raw = {}) {
    const id = cleanId(raw.id);
    const squadId = cleanId(raw.squadId);
    if (!id || !squadId) return null;
    const statusId = typeof raw.statusId === "string" && raw.statusId ? raw.statusId : null;
    const spec = statusId ? null : normalizeSpec({ ...raw.spec, duration: "permanent" });
    if (!statusId && !Object.keys(spec.dice).length) return null;
    return {
        id,
        squadId,
        name: String(raw.name ?? spec?.name ?? "").trim().slice(0, 60) || "Condition",
        img: imagePath(raw.img),
        statusId,
        spec,
        on: raw.on !== false
    };
}

export function normalizeConditions(raw) {
    const seen = new Set();
    return (Array.isArray(raw) ? raw : []).map(normalizeCondition).filter(c => c && !seen.has(c.id) && seen.add(c.id));
}

export function conditionPlan(conditions, squadMembers, actorEffects) {
    const wanted = new Map();
    for (const condition of conditions) {
        if (!condition.on) continue;
        for (const uuid of squadMembers[condition.squadId] ?? []) {
            if (!wanted.has(uuid)) wanted.set(uuid, new Set());
            wanted.get(uuid).add(condition.id);
        }
    }
    const create = [];
    const remove = [];
    for (const uuid of new Set([...wanted.keys(), ...Object.keys(actorEffects)])) {
        const want = wanted.get(uuid) ?? new Set();
        const have = new Set();
        const extra = [];
        for (const effect of actorEffects[uuid] ?? []) {
            if (want.has(effect.condition) && !have.has(effect.condition)) have.add(effect.condition);
            else extra.push(effect.id);
        }
        for (const conditionId of want) if (!have.has(conditionId)) create.push({ actorUuid: uuid, conditionId });
        if (extra.length) remove.push({ actorUuid: uuid, effectIds: extra });
    }
    return { create, remove };
}

export function describeCondition(condition) {
    const what = condition.spec ? describeSpec(condition.spec).replace(/ · [^·]+$/, "") : "status";
    return `${condition.name}: ${what}, on every squad member${condition.on ? "" : " (off)"}`;
}

export function isRemovableEffect(effect, moduleId) {
    const quick = effect?.flags?.[moduleId]?.[EFFECT_FLAG];
    if (quick?.condition) return false;
    return Boolean(quick) || [...(effect?.statuses ?? [])].length > 0;
}

const EFFECT_KINDS = new Set(["status", "custom", "remove", "removeGroup"]);

export function relayedEffectOp(op, { members, statusIds }) {
    if (!op || !EFFECT_KINDS.has(op.kind)) return null;
    const actorUuids = [...new Set(Array.isArray(op.actorUuids) ? op.actorUuids : [])].filter(uuid => typeof uuid === "string" && members.has(uuid));
    if (!actorUuids.length) return null;
    const group = cleanId(op.group);
    switch (op.kind) {
        case "status":
            return statusIds.has(op.statusId) ? { kind: "status", statusId: op.statusId, group, actorUuids } : null;
        case "custom":
            return { kind: "custom", spec: normalizeSpec(op.spec), img: typeof op.img === "string" ? op.img : null, group, actorUuids };
        case "remove":
            return cleanId(op.effectId) ? { kind: "remove", effectId: op.effectId, actorUuids } : null;
        default:
            return group ? { kind: "removeGroup", group, actorUuids } : null;
    }
}

const CONDITION_ACTIONS = new Set(["add", "toggle", "remove"]);

export function relayedConditionOp(op, { squadIds, statusIds }) {
    if (!op || !CONDITION_ACTIONS.has(op.action)) return null;
    if (op.action !== "add") return cleanId(op.id) ? { action: op.action, id: op.id } : null;
    const condition = normalizeCondition({ ...op.condition, id: "pending" });
    if (!condition || !squadIds.has(condition.squadId)) return null;
    if (condition.statusId && !statusIds.has(condition.statusId)) return null;
    const { id: _id, on: _on, ...rest } = condition;
    return { action: "add", condition: rest };
}
