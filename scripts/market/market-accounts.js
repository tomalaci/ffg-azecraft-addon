import { creditsOf } from "./shop-core.js";

export const escape = text => foundry.utils.escapeHTML(String(text ?? ""));
export const money = n => n.toLocaleString("en-US");

export function playersOf(actor) {
    return game.users.filter(user => !user.isGM && (actor.ownership[user.id] ?? 0) >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
}

export function tradersOf(user) {
    return game.actors
        .filter(actor => actor.type === "character" && (user.isGM ? playersOf(actor).length > 0 : actor.testUserPermission(user, "OWNER")))
        .sort((a, b) => (b === user.character) - (a === user.character) || a.name.localeCompare(b.name));
}

export function vehiclesOf(actor) {
    const owners = playersOf(actor);
    return game.actors.filter(vehicle => vehicle.type === "vehicle" && owners.some(user => vehicle.testUserPermission(user, "OWNER")));
}

export const creditsFor = actor => creditsOf(actor._source.system.stats?.credits?.value);

export async function settle(actor, delta, work) {
    const pay = async amount => {
        if (amount) await actor.update({ "system.stats.credits.value": creditsFor(actor) + amount });
    };
    await pay(delta);
    try {
        return await work();
    } catch (error) {
        await pay(-delta);
        throw error;
    }
}

export function announce(actor, html) {
    return ChatMessage.implementation.create({
        speaker: { alias: "Market" },
        content: `<p>${html}</p>`,
        whisper: [...new Set([...ChatMessage.getWhisperRecipients("GM"), ...playersOf(actor)].map(u => u.id))]
    });
}
