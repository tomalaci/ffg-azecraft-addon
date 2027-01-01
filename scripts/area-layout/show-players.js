const SOCKET = "module.ffg-azecraft-addon";
const TYPE = "areaLayoutShow";

export function showPlayers({ layout, tab, deck }) {
    game.socket.emit(SOCKET, { type: TYPE, layout, tab, deck });
}

export function initShowPlayers(onShow) {
    Hooks.once("ready", () => {
        game.socket.on(SOCKET, (message, senderId) => {
            if (message?.type === TYPE && !game.user.isGM && game.users.get(senderId)?.isGM) onShow(message);
        });
    });
}
