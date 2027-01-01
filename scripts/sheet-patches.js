const PATCHED = Symbol("azecraftSheetPatches");

function patchSheets() {
    const classes = new Set(Object.values(CONFIG.Actor.sheetClasses ?? {})
        .flatMap(byType => Object.values(byType).map(entry => entry.cls))
        .filter(Boolean));

    for (const cls of classes) {
        const proto = cls.prototype;
        if (!Object.hasOwn(proto, "getData") || proto.getData[PATCHED]) continue;
        const original = proto.getData;
        const wrapped = function (...args) {
            // The system's getData resets the sheet to the size it last remembered, which it updates only on its own
            // form submits and item hooks. Don't use pre*Item hooks for this: the system skips its own (with the
            // drop validation) when any other exist. An element already on the page means a re-render.
            if (this.element?.[0]?.isConnected && Number(this.position?.width)) {
                this.sheetWidth = this.position.width;
                this.sheetHeight = this.position.height;
            }
            return original.apply(this, args);
        };
        wrapped[PATCHED] = true;
        proto.getData = wrapped;
    }

    for (const cls of classes) {
        const proto = cls.prototype;
        if (!Object.hasOwn(proto, "activateListeners") || proto.activateListeners[PATCHED]) continue;
        const original = proto.activateListeners;
        const wrapped = function (html) {
            // The system calls getData({}) for every skill row, all started synchronously in here: share one result.
            const ownGetData = Object.hasOwn(this, "getData") ? this.getData : undefined;
            const getData = this.getData;
            let shared = null;
            this.getData = function (...args) {
                shared ??= getData.apply(this, args);
                return shared;
            };
            try {
                return original.call(this, html);
            } finally {
                if (ownGetData) this.getData = ownGetData;
                else delete this.getData;
            }
        };
        wrapped[PATCHED] = true;
        proto.activateListeners = wrapped;
    }
}

export function initSheetPatches() {
    // The system registers its sheets after awaits in its init hook, so they may not exist yet at setup.
    Hooks.once("setup", patchSheets);
    Hooks.once("ready", patchSheets);
}
