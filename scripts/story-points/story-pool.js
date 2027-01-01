export const SIDES = Object.freeze({ squad: "squad", threat: "threat" });

function count(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

export function normalizePool(pool) {
    return { squad: count(pool?.squad), threat: count(pool?.threat) };
}

export function poolSegments(pool) {
    const { squad, threat } = normalizePool(pool);
    return [...Array(squad).fill(SIDES.squad), ...Array(threat).fill(SIDES.threat)];
}

export function squadShare(pool) {
    const { squad, threat } = normalizePool(pool);
    return squad + threat ? squad / (squad + threat) : 0.5;
}

export function usePoint(pool, side) {
    const p = normalizePool(pool);
    if (side === SIDES.squad && p.squad > 0) return { squad: p.squad - 1, threat: p.threat + 1 };
    if (side === SIDES.threat && p.threat > 0) return { squad: p.squad + 1, threat: p.threat - 1 };
    return null;
}

export function shiftPool(pool, side, delta) {
    let p = normalizePool(pool);
    if (!(side in p)) return p;
    const steps = Math.trunc(delta);
    const other = side === SIDES.squad ? SIDES.threat : SIDES.squad;
    for (let i = 0; i < Math.abs(steps); i++) p = usePoint(p, steps > 0 ? other : side) ?? p;
    return p;
}

export function poolCapacity(pool) {
    const { squad, threat } = normalizePool(pool);
    return squad + threat;
}

export function resizePool(pool, delta) {
    let p = normalizePool(pool);
    const steps = Math.trunc(delta);
    for (let i = 0; i < Math.abs(steps); i++) {
        if (steps > 0) {
            p = p.squad <= p.threat ? { ...p, squad: p.squad + 1 } : { ...p, threat: p.threat + 1 };
        } else if (p.squad + p.threat > 0) {
            p = p.threat >= p.squad ? { ...p, threat: p.threat - 1 } : { ...p, squad: p.squad - 1 };
        }
    }
    return p;
}

export function toSystemPool(pool) {
    const p = normalizePool(pool);
    return { light: p.squad, dark: p.threat };
}

export function fromSystemPool(light, dark) {
    return normalizePool({ squad: light, threat: dark });
}

export function normalizeSquadPools(raw) {
    const owner = typeof raw?.owner === "string" && raw.owner ? raw.owner : null;
    const pools = {};
    for (const [id, pool] of Object.entries(raw?.pools ?? {})) {
        if (typeof id === "string" && id) pools[id] = normalizePool(pool);
    }
    return { owner, pools };
}

export function switchSquadPool(stored, livePool, activeId, squadIds = []) {
    const store = normalizeSquadPools(stored);
    const keep = new Set([...squadIds, activeId]);
    const pools = Object.fromEntries(Object.entries(store.pools).filter(([id]) => keep.has(id)));
    if (!activeId || store.owner === activeId || !store.owner) {
        const changed = store.owner !== activeId || Object.keys(pools).length !== Object.keys(store.pools).length;
        return { store: { owner: activeId ?? store.owner, pools }, pool: null, changed };
    }
    if (keep.has(store.owner)) pools[store.owner] = normalizePool(livePool);
    const pool = pools[activeId] ?? { squad: 0, threat: 0 };
    delete pools[activeId];
    return { store: { owner: activeId, pools }, pool, changed: true };
}
