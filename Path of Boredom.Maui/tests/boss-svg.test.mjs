import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { dumpBrowserDom } from './browser-dom.mjs';
import { BOSS_SVG_FPS, BOSS_SVG_URLS, bossSvgFrame, bossLayerTransform, drawBossSvg } from '../../Path of Boredom.Game/wwwroot/js/arpg-boss-svg.js';
import { BOSS_PROFILES } from '../../Path of Boredom.Game/wwwroot/js/arpg-boss-combat.js';

assert.equal(BOSS_SVG_FPS, 60);
const actor = pattern => ({ health: 100, maxHealth: 100, winding: 1.1, swing: 0, combat: { pattern, rest: 0 } });
for (const { id, recovery } of BOSS_PROFILES) {
    const svg = fs.readFileSync(new URL(BOSS_SVG_URLS[id]), 'utf8');
    const config = JSON.parse(svg.match(/<metadata id="animation-config">([\s\S]*?)<\/metadata>/)[1]);
    const layers = [...svg.matchAll(/data-layer="([^"]+)"/g)].map(match => match[1]);
    assert.equal(config.fps, BOSS_SVG_FPS);
    assert.ok(layers.length >= 8 && new Set(layers).size === layers.length);
    assert.ok(!/<image\b|<script\b/.test(svg), 'art must be vector geometry');
    if (id === 'hollow') for (const part of layers) assert.ok(svg.includes(`id="layer-${part}"`));
    const windups = [1, 2, 3].map(pattern => checkAttack(config, layers, pattern, recovery));
    if (id === 'hollow') {
        for (const pattern of [1, 2, 3]) {
            for (const part of ['root', ...layers]) {
                const pose = (state, progress) => bossLayerTransform(config.poses, part, { state, pattern, progress });
                const contact = pose('windup', 1);
                assert.deepEqual(contact, pose('release', 0), `${part} must not snap at damage time`);
                assert.deepEqual(contact, pose('release', 0.08), `${part} holds briefly on impact`);
                if (part === 'hammer') assert.ok(Math.abs(pose('windup', 0.65)[0] - contact[0]) < 90);
            }
        }
    }
    assert.equal(new Set(windups).size, 3, `${id} requires three distinct attack poses`);
    assert.equal(drawBossSvg({}, actor(1), id, 0), false, 'unloaded art retains the procedural fallback');
}

function checkAttack(config, layers, pattern, recovery) {
    const boss = actor(pattern), before = JSON.stringify(boss);
    const sample = (time, reduced = false) => bossSvgFrame(boss, time, reduced, recovery);
    const first = sample(0);
    assert.equal(first.state, 'windup');
    assert.strictEqual(sample(0.01), first, 'pose is held within each 1/60-second frame');
    assert.notStrictEqual(sample(0.017), first, 'pose advances at 60 fps');
    assert.equal(JSON.stringify(boss), before, 'sampling must not alter combat or save fields');
    boss.winding = 0.1;
    const prepared = sample(1);
    assert.equal(prepared.pattern, pattern);
    boss.winding = 0; boss.swing = 0.3; boss.combat.rest = recovery;
    const strike = sample(1.1);
    assert.equal(strike.state, 'release');
    boss.swing = 0;
    const impact = sample(1.1 + recovery * 0.2);
    for (const part of ['root', ...layers]) {
        for (const pose of [first, prepared, strike, impact]) {
            assert.ok(bossLayerTransform(config.poses, part, pose).every(Number.isFinite), `${pattern}/${part} must be finite`);
        }
    }
    assert.equal(sample(1.1 + recovery - 1 / 60).state, 'release');
    assert.equal(sample(1.1 + recovery + 1 / 60).state, 'idle', 'attack must return to idle after recovery');
    assert.deepEqual(sample(3, true), sample(4, true), 'reduced-motion pose is static');
    assert.equal(sample(0).state, 'idle', 'loaded/reset time must clear stale attack state');
    return JSON.stringify(['root', ...layers].map(part => bossLayerTransform(config.poses, part, prepared)));
}

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!fs.existsSync(edge)) {
    console.log('SKIP: SVG rasterization checks require Microsoft Edge');
} else {
    const assets = new URL('../../Path of Boredom.Game/wwwroot/', import.meta.url);
    async function checkBrowser() {
        const check = (condition, message) => { if (!condition) throw new Error(message); };
        const module = await import('./_content/PathOfBoredom.Game/js/arpg-boss-svg.js');
        const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
        const { drawBoss } = await import('./_content/PathOfBoredom.Game/js/arpg-boss-renderer.js');
        for (const id of Object.keys(module.BOSS_SVG_URLS)) await checkBoss(id);
        const missing = await import('./missing/js/arpg-boss-svg.js');
        check(await missing.loadBossSvg('hollow') === null, 'missing SVG must resolve without rejecting');
        check(!missing.drawBossSvg(ctx, { health: 100 }, 'hollow', 0), 'missing SVG retains old renderer');
        return 'PASS';

        async function checkBoss(id) {
        const pending = module.loadBossSvg(id);
        check(pending === module.loadBossSvg(id), `${id} reuses cached layers`);
        const art = await pending;
        check(art?.layers.length >= 8 && art.fps === 60, `load ${id} SVG and all layers`);
        const pixelsCached = art.layers.reduce((sum, layer) => sum + layer.image.width * layer.image.height, 0);
        check(pixelsCached < art.layers.length * 288 * Math.round(288 * art.viewBox[3] / art.viewBox[2]) * 0.75, 'trim transparent boss surfaces');
        for (const layer of art.layers) {
            const rgba = layer.image.getContext('2d').getImageData(0, 0, layer.image.width, layer.image.height).data;
            check(rgba[3] === 0, 'transparent layer corner');
            check(rgba.some((value, i) => i % 4 === 3 && value > 200), `visible ${layer.id} artwork`);
            check(layer.flash.width === layer.image.width, 'hit-flash layer must be cached');
        }
        const results = [];
        const render = (actor, time, reduced = false, integration = false) => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.save(); ctx.translate(200, 200);
            if (integration) drawBoss(ctx, actor, { id }, time, reduced);
            else check(module.drawBossSvg(ctx, actor, id, time, reduced), 'SVG renderer should succeed');
            ctx.restore();
            return [...ctx.getImageData(70, 50, 270, 320).data];
        };
        const resting = { health: 100, moving: false };
        const start = render(resting, 0), drift = render(resting, 0.35);
        check(start.some((v, i) => v !== drift[i]), `${id} has idle movement`);
        resting.moving = true;
        const walking = render(resting, 0.6), paused = render(resting, 0.6);
        check(walking.every((v, i) => v === paused[i]), `${id} freezes while paused`);
        for (const pattern of [1, 2, 3]) {
            for (const part of art.parts) {
                const sample = { pattern, state: 'release', progress: 0.2 };
                const peak = module.bossLayerTransform(art.poses, part, sample);
                const next = module.bossLayerTransform(art.poses, part, { ...sample, progress: 0.20001 });
                check(peak.every((v, i) => Math.abs(v - next[i]) < 0.001), `${id}/${part} continuous impact`);
                if (id === 'archive' && part === 'leafL' && pattern === 2) check(peak[3] < 0.3, 'page folds on its hinge');
            }
            const boss = { health: 100, winding: 1.1, swing: 0, combat: { pattern, rest: 0 } };
            const idle = render(boss, 0);
            boss.winding = 0.05;
            const ready = render(boss, 1);
            check(idle.some((value, i) => value !== ready[i]), 'windup must articulate the artwork');
            boss.winding = 0; boss.swing = 0.3; boss.combat.rest = 0.75;
            render(boss, 1.1);
            const impact = render(boss, 1.25);
            check(ready.some((value, i) => value !== impact[i]), 'release must differ from anticipation');
            results.push(ready.join(','));
            const before = JSON.stringify(boss);
            const direct = render(boss, 2);
            const integrated = render(boss, 2, false, true);
            check(direct.every((value, i) => value === integrated[i]), `drawBoss must use ${id} SVG`);
            check(before === JSON.stringify(boss), 'rendering must not modify the boss');
            boss.flash = 1;
            const flash = render(boss, 2);
            check(flash.some((v, i) => v !== direct[i]), 'damage flash changes visible artwork');
            boss.flash = 0;
            const reducedA = render(boss, 2, true), reducedB = render(boss, 4, true);
            check(reducedA.every((value, i) => value === reducedB[i]), 'reduced motion is static');
        }
        check(new Set(results).size === 3, 'all attack poses must look different');
        }
    }
    const html = `<html><body style="background:#233039"><canvas width="480" height="450"></canvas><pre id="result">WAIT</pre><script type="module">
        (${checkBrowser.toString()})().then(value => document.querySelector('#result').textContent = value)
        .catch(error => document.querySelector('#result').textContent = 'FAIL: ' + error.stack);
        </script></body></html>`;
    const prefix = '/nested/itch/';
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === prefix) { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
        if (['boss-svg', 'svg-art', 'boss-combat', 'campaign'].some(name => url.pathname === `${prefix}missing/js/arpg-${name}.js`)) {
            res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(new URL(`js/${url.pathname.split('/').pop()}`, assets))); return;
        }
        const start = `${prefix}_content/PathOfBoredom.Game/`, relative = url.pathname.slice(start.length), file = new URL(relative, assets);
        if (!url.pathname.startsWith(start) || !file.href.startsWith(assets.href) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
        res.setHeader('Content-Type', relative.endsWith('.js') ? 'text/javascript' : 'image/svg+xml');
        res.end(fs.readFileSync(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const dom = await dumpBrowserDom(edge, ['--virtual-time-budget=12000', `http://127.0.0.1:${server.address().port}${prefix}`]);
        assert.ok(dom.includes('<pre id="result">PASS</pre>'), dom.slice(-5000));
    } finally { server.close(); }
}
console.log('PASS: boss pose sampling, recovery and fallback; six layered boss encounters when Edge is available');
