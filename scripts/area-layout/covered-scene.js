const CHECK_EVERY = 250;
const LONGEST_PAUSE = 2000;
const SLOWEST_FPS = 1;
const STILL_CLASS = "azecraft-still";

/** Without a GPU, one frame of the scene can take longer than everything else on the page together. */
export class CoveredScene {
    #isCovered;
    #isBusy;
    #timer = null;
    #held = null;
    #drawnAt = 0;

    constructor({ isCovered, isBusy }) {
        this.#isCovered = isCovered;
        this.#isBusy = isBusy;
    }

    start() {
        this.#timer ??= setInterval(() => this.#check(), CHECK_EVERY);
    }

    stop() {
        clearInterval(this.#timer);
        this.#timer = null;
        this.#release();
    }

    #check() {
        const ticker = globalThis.canvas?.app?.ticker;
        if (!ticker || !this.#isCovered()) return this.#release();
        if (this.#held?.ticker !== ticker) this.#hold(ticker);
        const now = performance.now();
        if (document.hidden || (this.#isBusy() && now - this.#drawnAt < LONGEST_PAUSE)) return;
        this.#drawnAt = now;
        ticker.update();
    }

    #hold(ticker) {
        this.#release();
        this.#held = { ticker, autoStart: ticker.autoStart, minFPS: ticker.minFPS };
        ticker.autoStart = false;
        ticker.minFPS = SLOWEST_FPS;
        ticker.stop();
        document.body.classList.add(STILL_CLASS);
    }

    #release() {
        if (!this.#held) return;
        const { ticker, autoStart, minFPS } = this.#held;
        this.#held = null;
        Object.assign(ticker, { autoStart, minFPS });
        ticker.start();
        document.body.classList.remove(STILL_CLASS);
    }
}
