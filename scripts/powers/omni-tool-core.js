export function readyUnits(techPowers) {
    return techPowers.flatMap(power => power.id === "tech-sabotage" || !power.subtypes?.length
        ? [{ id: power.id, powerId: power.id, subtypeId: null, label: power.label.replace(/^Tech /, ""), group: power.label, icon: null }]
        : power.subtypes.map(subtype => ({
            id: `${power.id}:${subtype.id}`,
            powerId: power.id,
            subtypeId: subtype.id,
            label: subtype.label,
            group: power.label,
            icon: subtype.icon ?? null
        })));
}

export function normalizeReadied(raw, units) {
    const ids = new Set(Array.isArray(raw) ? raw : []);
    return units.filter(unit => ids.has(unit.id)).map(unit => unit.id);
}

export function toggleReadied(raw, unitId, units) {
    const current = normalizeReadied(raw, units);
    return current.includes(unitId) ? current.filter(id => id !== unitId) : normalizeReadied([...current, unitId], units);
}

export function isReadied(readied, powerId, subtypeId = null) {
    return readied.includes(powerId) || (subtypeId !== null && readied.includes(`${powerId}:${subtypeId}`));
}

export function pickOmniTool(items) {
    const tools = items.filter(item => item.type === "weapon" && /omni[\s-]?tool/i.test(item.name));
    return tools.find(item => item.equipped) ?? tools[0] ?? null;
}

export function omniToolStatus(tool, customizedRanks, techRank, readiedCount) {
    const softwareSlots = (tool?.software ?? []).reduce((sum, entry) => sum + Math.max(0, Number(entry.slots) || 0), 0);
    const total = tool ? Math.max(0, Number(tool.slots) || 0) + Math.max(0, Number(customizedRanks) || 0) : 0;
    const used = softwareSlots + readiedCount;
    return {
        hasTool: Boolean(tool),
        total,
        used,
        softwareSlots,
        readied: readiedCount,
        techRank: Math.max(0, Number(techRank) || 0),
        overSlots: used > total,
        overRank: readiedCount > Math.max(0, Number(techRank) || 0)
    };
}
