import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { dumpBrowserDom } from './browser-dom.mjs';
import { FLAME_FPS, FLAME_FRAME_COUNT, FLAME_SVG_IMAGE, GROUND_IMAGES, BRAZIER_IMAGE, flameFrameIndex, brazierPositions, removeBlackMatte, paintTiledGround, drawArenaBraziers } from '../../Path of Boredom.Game/wwwroot/js/arpg-environment.js';

assert.equal(FLAME_FPS, 60);
assert.equal(FLAME_FRAME_COUNT, 40);
assert.equal(FLAME_FRAME_COUNT / FLAME_FPS, 8 / 12, 'smoothing must not speed up the fire loop');
assert.equal(Object.keys(GROUND_IMAGES).length, 6);
for (let i = 0; i < 160; i++) {
    assert.equal(flameFrameIndex((i + 0.001) / FLAME_FPS), i % FLAME_FRAME_COUNT);
    assert.equal(flameFrameIndex((i + 0.999) / FLAME_FPS), i % FLAME_FRAME_COUNT);
    assert.equal(flameFrameIndex(i, true), 0);
}
assert.equal(flameFrameIndex(-1), 0);
assert.equal(flameFrameIndex(NaN), 0);
assert.deepEqual(brazierPositions(1100, 650), [[74, 75], [1026, 75], [74, 575], [1026, 575]]);
assert.equal(paintTiledGround({}, null, 'hollow', 1100, 650), false);
for (const art of [undefined, {}, { ground: null }, 0, 1, 2, 3, 4, 5]) {
    assert.equal(paintTiledGround({}, art, 'hollow', 1100, 650), false, 'missing ground must use the procedural fallback');
}
const runtime = fs.readFileSync(new URL('../../Path of Boredom.Game/wwwroot/js/arpg.js', import.meta.url), 'utf8');
assert.ok(runtime.includes('MAPS.map(map => makeFloor(map))'), 'startup must not pass array indexes as environment art');
const pixels = new Uint8ClampedArray(5 * 5 * 4);
for (let i = 0; i < 25; i++) pixels.set([1, 1, 1, 255], i * 4);
for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) pixels.set([255, 180, 90, 255], (y * 5 + x) * 4);
pixels.set([5, 5, 5, 255], 12 * 4);
removeBlackMatte(pixels, 5, 5);
assert.equal(pixels[3], 0, 'outer black becomes transparent');
assert.equal(pixels[12 * 4 + 3], 255, 'enclosed dark detail is preserved');
assert.equal(pixels[6 * 4 + 3], 255, 'bright subject remains opaque');

const assets = new URL('../../Path of Boredom.Game/wwwroot/', import.meta.url);
const baseAvailable = fs.existsSync(new URL(`images/environment/${BRAZIER_IMAGE}`, assets));
for (const file of [...Object.values(GROUND_IMAGES), FLAME_SVG_IMAGE]) {
    assert.ok(fs.existsSync(new URL(`images/environment/${file}`, assets)), `missing ${file}`);
}
const base = {}, flame = {}, calls = [];
const recording = {
    save() {}, restore() {},
    drawImage(...args) { calls.push(args); },
    fillRect() { throw new Error('placeholder pedestal must not be drawn over the new base'); }
};
drawArenaBraziers(recording, { brazier: base, flames: [flame] }, 0, true, 1100, 650);
assert.equal(calls.filter(([image]) => image === base).length, 4, 'use the new base at all four corners');
assert.equal(calls.filter(([image]) => image === flame).length, 4);
for (const [i, [x, y]] of brazierPositions(1100, 650).entries()) {
    assert.deepEqual(calls[i * 2], [base, x - 32, y - 32, 64, 64]);
    assert.deepEqual(calls[i * 2 + 1], [flame, x - 36, y - 71, 72, 72]);
}
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!fs.existsSync(edge)) {
    console.log('SKIP: image rendering checks require Microsoft Edge');
} else {
    async function checkImages(expectBase) {
        const check = (condition, message) => { if (!condition) throw new Error(message); };
        const artModule = await import('./_content/PathOfBoredom.Game/js/arpg-environment.js');
        const pending = artModule.loadEnvironmentArt();
        check(pending === artModule.loadEnvironmentArt(), 'loads should be shared');
        const art = await pending;
        check(Object.values(art.ground).every(Boolean), 'all six realm tiles must load');
        check(art.flames.length === 40 && art.flames.every(Boolean) && art.glow, 'all interpolated frames and glow must load');
        if (expectBase) {
            check(art.brazier && art.brazier !== art.glow, 'base and glow must load as separate images');
            const baseData = art.brazier.getContext('2d').getImageData(0, 0, 192, 192).data;
            check(baseData[3] === 0 && baseData.some((value, i) => i % 4 === 3 && value > 200), 'retain transparent base artwork');
        } else check(art.brazier === null, 'absent optional base must retain the procedural pedestal');
        const frame = art.flames[0], fc = frame.getContext('2d');
        check(fc.getImageData(0, 0, 1, 1).data[3] === 0, 'flame must have no opaque black corner');
        const rgba = fc.getImageData(0, 0, frame.width, frame.height).data;
        check(rgba.some((value, i) => i % 4 === 3 && value > 200), 'matte removal must retain the flame');
        const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
        const sums = [];
        for (const id of Object.keys(artModule.GROUND_IMAGES)) {
            ctx.clearRect(0, 0, 1100, 650);
            check(artModule.paintTiledGround(ctx, art, id, 1100, 650), `tile ${id}`);
            const right = ctx.getImageData(1099, 649, 1, 1).data;
            check(right[3] === 255, 'tiling must cover the last partial row and column');
            const a = ctx.getImageData(40, 40, 1, 1).data, b = ctx.getImageData(296, 296, 1, 1).data;
            check(a.every((value, i) => value === b[i]), 'tiles repeat at 256 units without stretching');
            sums.push([...ctx.getImageData(100, 100, 3, 3).data].join(','));
        }
        check(new Set(sums).size === 6, 'every realm must use a distinct image');
        const render = (time, reduced) => {
            ctx.clearRect(0, 0, 1100, 650);
            artModule.drawArenaBraziers(ctx, art, time, reduced, 1100, 650);
            return ctx.getImageData(0, 0, 1100, 650).data;
        };
        const first = render(0, false), next = render(1 / 60, false);
        check(first.some((value, i) => value !== next[i]), 'flame must advance after 1/60 second');
        const reducedA = render(0, true), reducedB = render(5, true);
        check(reducedA.every((value, i) => value === reducedB[i]), 'reduced motion must be static');
        for (const [x, y] of artModule.brazierPositions(1100, 650)) {
            const region = ctx.getImageData(x - 20, y - 55, 40, 70).data;
            check(region.some((value, i) => i % 4 === 3 && value > 0), 'all four corners must be populated');
        }
        render(1, false);
        artModule.drawArenaBraziers(ctx, null, 0, true, 1100, 650);
        const missingModule = await import('./missing/js/arpg-environment.js');
        const missing = await missingModule.loadEnvironmentArt();
        check(Object.values(missing.ground).every(image => image === null), 'failed images should not reject startup');
        check(missing.flames.every(image => image === null), 'failed animation should retain procedural fallback');
        check(missing.brazier === null, 'failed base should retain procedural pedestal');
        check(!missingModule.paintTiledGround(ctx, missing, 'hollow', 1100, 650), 'missing ground falls back');
        missingModule.drawArenaBraziers(ctx, missing, 0, true, 1100, 650);
        return 'PASS';
    }
    const html = `<html><body><canvas width="1100" height="650"></canvas><pre id="result">WAIT</pre><script type="module">
        (${checkImages.toString()})(${baseAvailable}).then(result => document.querySelector('#result').textContent = result)
            .catch(error => document.querySelector('#result').textContent = 'FAIL: ' + error.stack);
        </script></body></html>`;
    const prefix = '/nested/itch/';
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === prefix) { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
        if ([`${prefix}missing/js/arpg-environment.js`, `${prefix}missing/js/arpg-svg-art.js`].includes(url.pathname)) {
            res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(new URL(`js/${url.pathname.split('/').pop()}`, assets))); return;
        }
        const relative = url.pathname.slice(`${prefix}_content/PathOfBoredom.Game/`.length);
        const file = new URL(relative, assets);
        if (!url.pathname.startsWith(`${prefix}_content/PathOfBoredom.Game/`) || !file.href.startsWith(assets.href) || !fs.existsSync(fileURLToPath(file))) {
            res.statusCode = 404; res.end(); return;
        }
        res.setHeader('Content-Type', relative.endsWith('.js') ? 'text/javascript' : relative.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
        res.end(fs.readFileSync(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const dom = await dumpBrowserDom(edge, ['--virtual-time-budget=12000', `http://127.0.0.1:${server.address().port}${prefix}`]);
        assert.ok(dom.includes('<pre id="result">PASS</pre>'), dom.slice(-5000));
    } finally { server.close(); }
}
console.log('PASS: six realm assets, 60 fps/interpolated fire timing, four corner braziers, matte removal, nested Itch loading, reduced motion and failure fallbacks');
