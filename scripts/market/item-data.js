const INHERENT = "(inherent)";
const TYPES = new Set(["weapon", "armour", "gear"]);
const ADD = 2;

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
 * The system stores an item's inherent effect and adjusted encumbrance only when its sheet is saved;
 * without them armour gives no soak or defence and encumbrance isn't counted. It enables the effect
 * when the item is equipped.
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
