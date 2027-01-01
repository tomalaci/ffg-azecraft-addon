const SOCKET = "module.ffg-azecraft-addon";
const TYPE = "areaLaser";
const SEND_EVERY = 50;
const KEEP_ALIVE = 1000;
const EXPIRES = 2500;

export function mayShow(layout, { deck, room }) {
    const known = layout.decks[deck];
    return Boolean(known) && !known.unseen && (room === null || layout.rooms.some(r => r.id === room));
}

export class LaserSender {
    #pointer = null;
    #sent = null;
    #sentAt = 0;
    #timer = null;

    /** `locate` runs only when a position is sent, not for every mouse move. */
    point(layoutId, locate) {
        this.#pointer = { layout: layoutId, locate };
        if (this.#timer) return;
        this.#send();
        this.#timer = setInterval(() => {
            if (this.#pointer !== this.#sent || Date.now() - this.#sentAt >= KEEP_ALIVE) this.#send();
        }, SEND_EVERY);
    }

    stop() {
        if (!this.#timer) return;
        clearInterval(this.#timer);
        this.#timer = null;
        this.#pointer = null;
        game.socket.emit(SOCKET, { type: TYPE, off: true });
    }

    #send() {
        this.#sent = this.#pointer;
        this.#sentAt = Date.now();
        const { layout, locate } = this.#pointer;
        game.socket.emit(SOCKET, { type: TYPE, layout, ...locate() });
    }
}

const pointers = new Map();

export const pointersOn = layoutId => [...pointers].filter(([, { pointer }]) => pointer.layout === layoutId).map(([userId, { pointer }]) => ({ ...pointer, userId }));

export function initLaser(onChange) {
    const forget = userId => {
        clearTimeout(pointers.get(userId)?.timer);
        pointers.delete(userId);
    };
    Hooks.once("ready", () => {
        game.socket.on(SOCKET, (message, senderId) => {
            if (message?.type !== TYPE) return;
            forget(senderId);
            if (!message.off) {
                const timer = setTimeout(() => {
                    forget(senderId);
                    onChange();
                }, EXPIRES);
                pointers.set(senderId, { pointer: message, timer });
            }
            onChange();
        });
    });
}
