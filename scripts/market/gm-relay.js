// Foundry doesn't let players create world documents or browse files, so the active GM's client does it for them.

const MODULE_ID = "ffg-azecraft-addon";
const SOCKET = `module.${MODULE_ID}`;
const REPLY = "itemMakerReply";
const REQUEST_TIMEOUT = 20000;

const pending = new Map();
const handlers = new Map();

function isActiveGM() {
    return game.user.isGM && game.user === game.users.activeGM;
}

function runsLocally() {
    return isActiveGM() || (game.user.isGM && !game.users.activeGM);
}

let gmQueue = Promise.resolve();
function queueGM(task) {
    const run = gmQueue.then(task);
    gmQueue = run.catch(() => {});
    return run;
}

export function registerRelay(type, handler, { queued = true } = {}) {
    handlers.set(type, queued ? (payload, user) => queueGM(() => handler(payload, user)) : handler);
}

export async function request(type, payload) {
    return runsLocally() ? handlers.get(type)(payload, game.user) : ask(type, payload);
}

function ask(type, payload) {
    if (!game.users.activeGM) return Promise.reject(new Error("A GM needs to be online for this."));
    const requestId = foundry.utils.randomID(16);
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            pending.delete(requestId);
            reject(new Error("No answer from the GM's client. Try again in a moment."));
        }, REQUEST_TIMEOUT);
        pending.set(requestId, { resolve, reject, timer });
        game.socket.emit(SOCKET, { ...payload, type, requestId }, { recipients: [game.users.activeGM.id] });
    });
}

function answer(message) {
    const waiting = pending.get(message.requestId);
    if (!waiting || message.userId !== game.user.id) return;
    clearTimeout(waiting.timer);
    pending.delete(message.requestId);
    if (message.error) waiting.reject(new Error(message.error));
    else waiting.resolve(message.result);
}

function onSocket(message, senderId) {
    // Any client can send on this socket, so a reply counts only when it comes from a GM.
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
