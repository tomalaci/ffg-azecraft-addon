/**
 * What the system stores on an item only when its sheet is saved, for items made by a script (pure,
 * unit-tested). Without it, armour gives no soak or defence when worn, and weapons and armour don't
 * count towards the character's encumbrance.
 */

/** The Active Effect with what an item's own numbers do to the character carrying it. */
const INHERENT = "(inherent)";
const TYPES = new Set(["weapon", "armour", "gear"]);
const ADD = 2; // CONST.ACTIVE_EFFECT_MODES.ADD

const number = value => Number(value) || 0;

function inherentChanges(type, system = {}) {
    const change = (key, value) => ({ key: `system.stats.${key}`, mode: ADD, value: String(number(value)) });
    const changes = [change("encumbrance.value", system.encumbrance?.value)];
    if (type === "armour") {
        const defence = system.defence?.value;
        changes.push(change("defence.melee", defence), change("defence.ranged", defence), change("soak.value", system.soak?.value));
    }
    return changes;
}

/**
 * Item data (plain) with an inherent effect and a stored encumbrance that match its numbers. A new
 * effect is off, as on any item that is not equipped; the system turns it on when the item is.
 */
export function completeItemData(data) {
    const { type, system, effects = [] } = data;
    if (!TYPES.has(type)) return data;
    const changes = inherentChanges(type, system);
    const inherent = effects.find(effect => effect.name === INHERENT) ?? { name: INHERENT, img: "icons/svg/aura.svg", transfer: true, disabled: true };
    return {
        ...data,
        system: { ...system, encumbrance: { ...system.encumbrance, adjusted: number(system.encumbrance?.value) } },
        effects: [{ ...inherent, changes }, ...effects.filter(effect => effect.name !== INHERENT)]
    };
}
