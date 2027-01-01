function key(name) {
    return String(name ?? "").replace(/\(.*?\)/g, "").trim().toLowerCase();
}

export function qualityRank(qualities, name) {
    const found = (qualities ?? []).find(quality => key(quality.name) === key(name));
    if (!found) return 0;
    const rank = Number(found.totalRanks);
    return Number.isFinite(rank) && rank > 0 ? rank : 1;
}

export function hasQuality(qualities, name) {
    return (qualities ?? []).some(quality => key(quality.name) === key(name));
}

export function hitDamage(weaponDamage, successes) {
    const hits = Math.max(0, Number(successes) || 0);
    return hits > 0 ? Math.max(0, Number(weaponDamage) || 0) + hits : 0;
}

export function effectiveSoak(soak, { pierce = 0, breach = 0 } = {}) {
    return Math.max(0, (Number(soak) || 0) - pierce - 10 * breach);
}

export function damageAfterSoak(damage, soak, qualities = {}) {
    return Math.max(0, (Number(damage) || 0) - effectiveSoak(soak, qualities));
}
