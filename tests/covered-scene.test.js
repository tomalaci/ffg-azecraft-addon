import { test } from "node:test";
import assert from "node:assert/strict";
import { CoveredScene } from "../scripts/ui/covered-scene.js";

test("a covered scene is drawn a few times a second, rarely while a window is in use, and normally afterwards", t => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    let now = 10000;
    t.mock.method(performance, "now", () => now);
    const ticker = { started: true, autoStart: true, minFPS: 10, drawn: 0, start() { this.started = true; }, stop() { this.started = false; }, update() { this.drawn++; } };
    globalThis.canvas = { app: { ticker } };
    const classes = new Set();
    globalThis.document = { hidden: false, body: { classList: { add: name => classes.add(name), remove: name => classes.delete(name) } } };
    t.after(() => { delete globalThis.canvas; delete globalThis.document; });
    const scene = new CoveredScene();
    const window = { coversScene: true, inUse: false };
    const other = { coversScene: true, inUse: false };
    const drawnIn = seconds => {
        const before = ticker.drawn;
        for (let i = 0; i < seconds * 4; i++) { now += 250; t.mock.timers.tick(250); }
        return ticker.drawn - before;
    };
    scene.add(window);
    assert.equal(drawnIn(2), 8);
    assert.deepEqual([ticker.started, ticker.autoStart, classes.size], [false, false, 1]);
    window.inUse = true;
    assert.equal(drawnIn(4), 2);
    window.coversScene = false;
    assert.equal(drawnIn(1), 0);
    assert.deepEqual([ticker.started, ticker.autoStart, ticker.minFPS], [true, true, 10]);
    window.coversScene = true;
    drawnIn(1);
    scene.add(other);
    drawnIn(1);
    scene.remove(window);
    drawnIn(1);
    assert.equal(ticker.started, false);
    scene.remove(other);
    assert.deepEqual([ticker.started, ticker.autoStart, classes.size], [true, true, 0]);
});
