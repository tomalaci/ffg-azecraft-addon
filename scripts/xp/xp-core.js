export const LOG_ACTIONS = ["granted", "adjusted", "purchased", "refunded", "undid"];
export const CHANGE_MODES = ["add", "reduce", "set"];

const int = value => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.trunc(number) : 0;
};

export function xpSummary(experience) {
    const total = int(experience?.total);
    const available = int(experience?.available);
    return { total, available, spent: total - available };
}

// The system's own Adjust XP also changed the total, and was used to give XP as well as to record spending:
// an old entry that raised the recorded total by exactly its amount gave XP. The system's log is newest first.
export function spentFromLog(log) {
    let spent = 0;
    let previousTotal = 0;
    for (const entry of [...(Array.isArray(log) ? log : [])].reverse()) {
        const cost = int(entry?.xp?.cost);
        const total = Number(entry?.xp?.total);
        if (entry?.action === "purchased") spent += Math.abs(cost);
        else if (entry?.action === "refunded") spent -= Math.abs(cost);
        else if (entry?.action === "adjusted") {
            const given = cost > 0 && Number.isFinite(total) && total - previousTotal === cost;
            if (!given) spent -= cost;
        }
        if (Number.isFinite(total)) previousTotal = total;
    }
    return Math.max(0, spent);
}

// The system's own Adjust XP lowered the stored total when XP was spent, so it can be too low.
export function xpStatus(experience, log) {
    const stored = xpSummary(experience);
    const spent = Math.max(spentFromLog(log), stored.spent);
    const total = stored.available + spent;
    return { total, available: stored.available, spent, storedTotal: stored.total, needsRepair: total !== stored.total };
}

export function applyXpChange(current, mode, amount) {
    const total = int(current?.total);
    const available = int(current?.available);
    const value = int(amount);
    if (!CHANGE_MODES.includes(mode)) return { delta: 0, total, available, error: `Unknown change: ${mode}` };
    if (value < 0) return { delta: 0, total, available, error: "Use a positive amount." };
    const delta = mode === "add" ? value : mode === "reduce" ? -value : value - total;
    if (total + delta < 0) return { delta: 0, total, available, error: `Total XP cannot go below 0 (it is ${total}).` };
    return { delta, total: total + delta, available: available + delta };
}

export function logDate(now = new Date()) {
    return now.toISOString().slice(0, 10);
}

export function changeLogEntry({ delta, total, available }, reason, now = new Date()) {
    return {
        action: "granted",
        id: undefined,
        xp: { cost: delta, available, total },
        date: logDate(now),
        description: String(reason ?? "").trim()
    };
}

export function entryDelta(entry) {
    const cost = int(entry?.xp?.cost);
    if (entry?.action === "purchased") return -Math.abs(cost);
    if (entry?.action === "refunded") return Math.abs(cost);
    return cost;
}

const ACTION_LABELS = { granted: "Given", adjusted: "Adjusted", purchased: "Purchased", refunded: "Refunded", undid: "Undone" };

export function actionLabel(action) {
    return ACTION_LABELS[action] ?? String(action ?? "");
}

export function ledgerRow({ actorId, actorName, gm, mode, amount, before, after, reason }, now = new Date()) {
    return {
        time: now.toISOString(),
        actorId,
        actorName,
        gm,
        mode,
        amount: int(amount),
        delta: after.total - before.total,
        before: { total: before.total, available: before.available },
        after: { total: after.total, available: after.available },
        reason: String(reason ?? "").trim()
    };
}

export function signed(value) {
    const number = int(value);
    return number > 0 ? `+${number}` : number < 0 ? `−${Math.abs(number)}` : "0";
}

export function changeLabel(mode, amount) {
    if (mode === "set") return `Set total to ${int(amount)}`;
    if (mode === "repair") return "Repair stored total";
    if (mode === "adjust") return "Adjust available";
    return `${mode === "reduce" ? "Reduce" : "Add"} ${int(amount)}`;
}
