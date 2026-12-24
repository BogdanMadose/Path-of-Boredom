import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { dumpBrowserDom } from './browser-dom.mjs';
import { HERO_SVG_FPS, HERO_SVG_URLS, heroSvgFrame, heroSvgPose, drawHeroSvg } from '../../Path of Boredom.Game/wwwroot/js/arpg-hero-svg.js';
const subject = () => ({ health: 100, vx: 0, vy: 0, facing: Math.PI / 2 });
assert.equal(HERO_SVG_FPS, 60);
assert.deepEqual(Object.keys(HERO_SVG_URLS).sort(), ['knight', 'ranger', 'sorcerer', 'warden']);
const configs = {};
for (const [id, url] of Object.entries(HERO_SVG_URLS)) {
    const source = fs.readFileSync(new URL(url), 'utf8');
    assert.ok(!/<image\b|<script\b/.test(source), 'heroes must be vector artwork, not embedded PNGs');
    configs[id] = JSON.parse(source.match(/<metadata id="animation-config">([\s\S]*?)<\/metadata>/)[1]);
    assert.equal(configs[id].fps, 60);
    for (const action of ['walk', 'attack', 'cast', 'guard', 'dodge', 'flask', 'hurt', 'death']) {
        assert.equal(configs[id].poses[action].length, 2);
        for (const progress of [0, 0.1, 0.3, 0.5, 0.8, 1]) {
            const pose = heroSvgPose(configs[id], { action, progress, time: 1 });
            assert.ok(Object.values(pose).flat().every(Number.isFinite), `${id}/${action} has valid transforms`);
            if (action !== 'death') assert.ok(Math.abs(pose.root?.[0] || 0) <= 15, `${id}/${action} must stay upright`);
        }
    }
}
const actor = subject(), before = JSON.stringify(actor);
const first = heroSvgFrame(actor, 0);
assert.strictEqual(heroSvgFrame(actor, 0.01), first, 'sample at 60 fps');
assert.notStrictEqual(heroSvgFrame(actor, 0.017), first);
assert.equal(JSON.stringify(actor), before, 'sampling must not modify saves');
const frozen = subject(); heroSvgFrame(frozen, 0); frozen.health = 0;
assert.equal(heroSvgFrame(frozen, 0).action, 'death', 'defeat must update even if simulation time freezes within the same animation frame');
for (const [timer, action] of [['swing', 'attack'], ['casting', 'cast'], ['guarding', 'guard'], ['rolling', 'dodge'], ['potion', 'flask']]) {
    const a = subject(); heroSvgFrame(a, 0); a[timer] = 1;
    assert.equal(heroSvgFrame(a, 1).action, action);
    a[timer] = 0;
    assert.equal(heroSvgFrame(a, 2).action, 'idle', `${action} must finish`);
}
const hurt = subject(); heroSvgFrame(hurt, 0); hurt.health = 90;
assert.equal(heroSvgFrame(hurt, 1).action, 'hurt');
hurt.health = 0;
assert.deepEqual(heroSvgFrame(hurt, 2), { action: 'death', progress: 1, time: 2 });
assert.equal(drawHeroSvg({}, subject(), 'unknown', 0, false), false, 'unsupported heroes retain fallback');
const graphics = fs.readFileSync(new URL('../../Path of Boredom.Game/wwwroot/js/arpg-graphics.js', import.meta.url), 'utf8');
assert.ok(!graphics.includes('arpg-knight-sprites'), 'shared renderer must not load Knight PNGs');

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!fs.existsSync(edge)) console.log('SKIP: SVG browser checks require Microsoft Edge');
else {
    const assets = new URL('../../Path of Boredom.Game/wwwroot/', import.meta.url), pngRequests = [];
    async function checkBrowser() {
        const check = (condition, message) => { if (!condition) throw new Error(message); };
        const module = await import('./_content/PathOfBoredom.Game/js/arpg-hero-svg.js');
        const { drawHero } = await import('./_content/PathOfBoredom.Game/js/arpg-graphics.js');
        const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
        const palettes = [];
        const render = (a, id, time, reduced = false, integration = false) => {
            ctx.clearRect(0, 0, 400, 400); ctx.save(); ctx.translate(200, 200);
            if (integration) drawHero(ctx, a, { weaponType: { knight: 'blade', ranger: 'bow', warden: 'hammer', sorcerer: 'staff' }[id] }, 0, 0, time, reduced);
            else check(module.drawHeroSvg(ctx, a, id, time, reduced), `draw ${id}`);
            ctx.restore(); return [...ctx.getImageData(0, 0, 400, 400).data];
        };
        for (const id of ['knight', 'ranger', 'warden', 'sorcerer']) {
            const promise = module.loadHeroSvg(id);
            check(promise === module.loadHeroSvg(id), 'reuse cache');
            const art = await promise;
            check(art?.layers.length >= 9, `load layered ${id} SVG`);
            const pixelsCached = art.layers.reduce((sum, layer) => sum + layer.image.width * layer.image.height, 0);
            check(pixelsCached < art.layers.length * 240 * 336 * 0.75, `trim transparent ${id} surfaces`);
            for (const layer of art.layers) {
                const data = layer.image.getContext('2d').getImageData(0, 0, layer.image.width, layer.image.height).data;
                check(data[3] === 0, 'transparent background');
                check(data.some((value, i) => i % 4 === 3 && value > 200), `visible ${id}/${layer.id}`);
            }
            const a = { health: 100, facing: Math.PI / 2 }, snapshot = JSON.stringify(a);
            const idle = render(a, id, 0);
            check(idle.some((value, i) => i % 4 === 3 && value > 0), 'visible character');
            palettes.push(idle.join(','));
            const integrated = render(a, id, 0, false, true);
            check(integrated.some((value, i) => i % 4 === 3 && value > 0), 'shared renderer must draw the jointed hero');
            check(idle.some((value, i) => value !== integrated[i]), 'jointed volume replaces the flat SVG in the shared renderer');
            check(snapshot === JSON.stringify(a), 'rendering must not mutate combat state');
            const drawImage = ctx.drawImage;
            let headTransform, layerTransforms = [];
            ctx.drawImage = function (...args) {
                headTransform = this.getTransform();
                layerTransforms.push([headTransform.a, headTransform.b, headTransform.c, headTransform.d, headTransform.e, headTransform.f]);
                return drawImage.apply(this, args);
            };
            try {
                for (let direction = 0; direction < 8; direction++) {
                    const facing = direction * Math.PI / 4;
                    for (const timer of [null, 'vx', 'swing', 'casting', 'rolling']) {
                        const turning = { health: 100, facing, weaponFacing: facing + Math.PI,
                            rollX: Math.cos(facing), rollY: Math.sin(facing) };
                        module.heroSvgFrame(turning, 0);
                        if (timer) turning[timer] = timer === 'vx' ? 20 : 1;
                        render(turning, id, 1);
                        render(turning, id, 1.25);
                        check(headTransform.d > 0 && Math.abs(headTransform.c / headTransform.d) < 0.6,
                            `${id}/${timer}/${direction}: upright screen-space head, never sideways or upside down`);
                        check((headTransform.a * headTransform.d - headTransform.b * headTransform.c < 0)
                            === (Math.cos(facing) < -0.01), `${id}: horizontal facing only`);
                    }
                }
                const walking = { health: 100, facing: Math.PI / 2, vx: 30 }, frames = new Set();
                for (let frame = 0; frame < 6; frame++) {
                    layerTransforms = [];
                    render(walking, id, (frame + 0.001) / 60);
                    frames.add(JSON.stringify(layerTransforms));
                }
                check(frames.size === 6, `${id}: six different rendered poses within 1/10 second`);
                const paused = render(walking, id, 0.2), pausedAgain = render(walking, id, 0.2);
                check(paused.every((value, i) => value === pausedAgain[i]), 'paused animation must not drift');
            } finally { ctx.drawImage = drawImage; }
            for (const [timer, action] of [['swing', 'attack'], ['casting', 'cast'], ['guarding', 'guard'], ['rolling', 'dodge'], ['potion', 'flask'], ['health', 'hurt'], ['vx', 'walk']]) {
                const b = { health: 100, facing: Math.PI / 2 };
                module.heroSvgFrame(b, 0); b[timer] = timer === 'health' ? 90 : timer === 'vx' ? 20 : 1;
                render(b, id, 1);
                const active = render(b, id, 1.25);
                check(idle.some((value, i) => value !== active[i]), `animate ${id}/${action}`);
            }
            const reducedA = render(a, id, 3, true), reducedB = render(a, id, 4, true);
            check(reducedA.every((value, i) => value === reducedB[i]), 'reduced motion is static');
            const dead = render({ health: 0, facing: Math.PI / 2 }, id, 5);
            check(idle.some((value, i) => value !== dead[i]), 'defeated pose');
        }
        check(new Set(palettes).size === 4, 'four distinct hero designs');
        const missing = await import('./missing/js/arpg-hero-svg.js');
        check(await missing.loadHeroSvg('knight') === null, 'missing SVG must resolve without rejecting');
        check(!missing.drawHeroSvg(ctx, { health: 100 }, 'knight', 0, false), 'procedural fallback remains');
        return 'PASS';
    }
    const html = `<html><body><canvas width="400" height="400"></canvas><pre id="result">WAIT</pre><script type="module">
        (${checkBrowser.toString()})().then(value => document.querySelector('#result').textContent = value)
        .catch(error => document.querySelector('#result').textContent = 'FAIL: ' + error.stack);</script></body></html>`;
    const prefix = '/nested/itch/';
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname.endsWith('.png')) pngRequests.push(url.pathname);
        if (url.pathname === prefix) { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
        if ([`${prefix}missing/js/arpg-hero-svg.js`, `${prefix}missing/js/arpg-svg-art.js`].includes(url.pathname)) {
            res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(new URL(`js/${url.pathname.split('/').pop()}`, assets))); return;
        }
        const start = `${prefix}_content/PathOfBoredom.Game/`, relative = url.pathname.slice(start.length), file = new URL(relative, assets);
        if (!url.pathname.startsWith(start) || !file.href.startsWith(assets.href) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
        res.setHeader('Content-Type', relative.endsWith('.js') ? 'text/javascript' : 'image/svg+xml'); res.end(fs.readFileSync(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const dom = await dumpBrowserDom(edge, ['--virtual-time-budget=12000', `http://127.0.0.1:${server.address().port}${prefix}`]);
        assert.ok(dom.includes('<pre id="result">PASS</pre>'), dom.slice(-5000));
        assert.equal(pngRequests.length, 0, 'SVG heroes must not request the old PNGs');
    } finally { server.close(); }
}
console.log('PASS: four SVG heroes, upright eight-direction facing, all poses, 60 fps, no PNG loads, nested paths, reduced motion and failure fallbacks');
