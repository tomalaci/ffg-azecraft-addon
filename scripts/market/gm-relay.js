/**
 * Requests that players (and other GMs) relay to the active GM's client over the module socket, for
 * the Market's makers: players may not create world documents or browse files themselves.
 *
 * A feature registers a handler per request type; the active GM's client runs it and replies to the
 * sender only. Replies count only when they come from a GM.
 */

const MODULE_ID = "ffg-azecraft-addon";
const SOCKET = `module.${MODULE_ID}`;
const REPLY = "itemMakerReply";
const REQUEST_TIMEOUT = 20000;

const pending = new Map();
const handlers = new Map();

export function isActiveGM() {
    return game.user.isGM && game.user === game.users.activeGM;
}

/** Whether this client should do the work itself (the active GM, or a GM with no active GM around). */
export function runsLocally() {
    return isActiveGM() || (game.user.isGM && !game.users.activeGM);
}

/** One GM task at a time, so two requests never both create the same folder. */
let gmQueue = Promise.resolve();
export function queueGM(task) {
    const run = gmQueue.then(task);
    gmQueue = run.catch(() => {});
    return run;
}

/**
 * Handle requests of `type` on the active GM's client: `handler(message, user)` returns (a promise
 * of) the reply's result, or throws an Error whose message the sender sees.
 */
export function registerRelay(type, handler) {
    handlers.set(type, handler);
}

/** Ask the active GM's client; resolves with its reply or rejects after a timeout. */
export function ask(type, payload) {
    if (!game.users.activeGM) return Promise.reject(new Error("A GM needs to be online for this."));
    const requestId = foundry.utils.randomID(16);
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            pending.delete(requestId);
            reject(new Error("No answer from the GM's client. Try again in a moment."));
        }, REQUEST_TIMEOUT);
        pending.set(requestId, { resolve, reject, timer });
        game.socket.emit(SOCKET, { type, requestId, ...payload }, { recipients: [game.users.activeGM.id] });
    });
}

function answer(message) {
    const request = pending.get(message.requestId);
    if (!request || message.userId !== game.user.id) return;
    clearTimeout(request.timer);
    pending.delete(message.requestId);
    if (message.error) request.reject(new Error(message.error));
    else request.resolve(message.result);
}

function onSocket(message, senderId) {
    // Replies only count from a GM (anyone could send a message with the right request id).
    if (message?.type === REPLY) return game.users.get(senderId)?.isGM ? answer(message) : undefined;
    const handler = handlers.get(message?.type);
    if (!handler || !isActiveGM()) return;
    const user = game.users.get(senderId);
    if (!user || user.isSelf) return;
    const reply = (result, error) => game.socket.emit(SOCKET, { type: REPLY, requestId: message.requestId, userId: user.id, result, error }, { recipients: [user.id] });
    Promise.resolve()
        .then(() => handler(message, user))
        .then(result => reply(result), error => {
            console.warn(`Azecraft | ${message.type} failed`, error);
            reply(null, error?.message || "The GM's client could not do that.");
        });
}

let listening = false;
export function initGMRelay() {
    if (listening) return;
    listening = true;
    Hooks.once("ready", () => game.socket.on(SOCKET, onSocket));
}
