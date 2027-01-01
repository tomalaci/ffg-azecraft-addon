/**
 * Market: who trades, with what credits. Shared by buying (market-shop.js) and selling (market-sell.js).
 */

import { creditsOf } from "./shop-core.js";

export const escape = text => foundry.utils.escapeHTML(String(text ?? ""));
export const money = n => n.toLocaleString("en-US");

/** The players (not GMs) who own a character by name. */
export function playersOf(actor) {
    return game.users.filter(user => !user.isGM && (actor.ownership[user.id] ?? 0) >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
}

/** Characters a user can buy and sell for: their own; for a GM, every player's. */
export function tradersOf(user) {
    return game.actors
        .filter(actor => actor.type === "character" && (user.isGM ? playersOf(actor).length > 0 : actor.testUserPermission(user, "OWNER")))
        .sort((a, b) => (b === user.character) - (a === user.character) || a.name.localeCompare(b.name));
}

/** The vehicles a character's players own. */
export function vehiclesOf(actor) {
    const owners = playersOf(actor);
    return game.actors.filter(vehicle => vehicle.type === "vehicle" && owners.some(user => vehicle.testUserPermission(user, "OWNER")));
}

export const creditsFor = actor => creditsOf(actor._source.system.stats?.credits?.value);

/**
 * Change a character's credits by `delta` and do the `work` that goes with it. The credits move first
 * and move back if the work fails, so an error never leaves a free item or a lost one behind.
 */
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

/** Tell the GMs and the character's players about a purchase or sale. */
export function announce(actor, html) {
    return ChatMessage.implementation.create({
        speaker: { alias: "Market" },
        content: `<p>${html}</p>`,
        whisper: [...new Set([...ChatMessage.getWhisperRecipients("GM"), ...playersOf(actor)].map(u => u.id))]
    });
}
