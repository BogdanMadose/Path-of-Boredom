import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { dumpBrowserDom } from './browser-dom.mjs';
import { HERO_RIG_PROFILES, heroRigFrame, buildHeroRigMesh, projectHeroPoint, solveHeroLimb, drawHeroRig } from '../../Path of Boredom.Game/wwwroot/js/arpg-hero-rig.js';

const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const actor = () => ({ health: 100, x: 0, y: 0, vx: 0, vy: 0, facing: Math.PI / 2 });
for (const target of [[0, 0, -20], [15, 3, 10], [0, 0, 0], [1000, 200, -400]]) {
    const limb = solveHeroLimb([0, 0, 0], target, 12.5, 14, [15, 0, -8]);
    assert.ok(limb.flat().every(Number.isFinite));
    assert.ok(Math.abs(distance(limb[0], limb[1]) - 12.5) < 1e-6);
    assert.ok(Math.abs(distance(limb[1], limb[2]) - 14) < 1e-6);
}
assert.ok(solveHeroLimb([0, 0, 0], [0, 0, -20], 12.5, 14, [15, 0, -8])[1][0] > 0, 'bend pole controls joint direction');
assert.equal(drawHeroRig({}, actor(), 'unknown', 0, false), false);
for (const id of ['knight', 'warden']) for (const fps of [30, 60]) {
    for (let h = 0; h < 32; h++) {
        const a = { ...actor(), facing: h * Math.PI / 16 };
        const interval = Math.round(fps / 3);
        let last, lastSweep, side;
        for (let i = 0; i < interval * 4; i++) {
            a.swing = Math.max(0, 0.26 - (i % interval) / fps);
            const frame = heroRigFrame(a, id, i / fps, false, fps);
            const [x, y] = projectHeroPoint(frame.weaponAxis);
            const angle = Math.atan2(y, x);
            if (i % interval === 0) {
                side = frame.melee.side;
                assert.ok(side * Math.sin(angle - a.facing) >= -1e-6, 'starts on the current side of aim');
            }
            if (i) {
                const delta = Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
                assert.ok(Math.abs(delta) <= 16.51 / fps, `${id} snapped at ${fps} fps, heading ${h}, tick ${i}`);
                if (frame.melee.sweep > 0.001 && lastSweep < 0.999) {
                    assert.ok(side * delta <= 1e-6, `${id} reversed during a cut at ${fps} fps, heading ${h}, tick ${i}`);
                }
            }
            last = angle; lastSweep = frame.melee.sweep;
        }
    }
}
for (const id of ['knight', 'warden']) for (let heading = 0; heading < 8; heading++) {
    const a = { ...actor(), facing: heading * Math.PI / 4, swing: 0.26 };
    const sides = [];
    let ready;
    for (let i = 0; i <= 36; i++) {
        if (i > 0) a.swing = Math.max(0, 0.26 - i / 60);
        const frame = heroRigFrame(a, id, i / 60);
        ready ??= frame;
        assert.ok(distance(frame.arms[0][2], ready.arms[0][2]) < 10, `${id} grip stays near the chest`);
        if (i === 36) assert.ok(Math.abs(frame.melee.direction - ready.melee.direction) < 0.02, 'recovery must not turn through a full circle');
        const [x, y] = projectHeroPoint(frame.weaponAxis);
        assert.ok(Math.hypot(x, y) > 0.75, 'visible weapon length');
        sides.push(y * Math.cos(a.facing) - x * Math.sin(a.facing));
        const spacing = id === 'warden' ? 8 : 6;
        const support = frame.arms[0][2].map((v, k) => v - spacing * frame.weaponAxis[k]);
        assert.ok(distance(support, frame.arms[1][2]) < 0.01, `${id} support hand meets handle at ${heading}:${i}`);
        if (!i) assert.ok(y < -0.25, 'raised ready position');
    }
    assert.ok(Math.max(...sides) > 0.45 && Math.min(...sides) < -0.45, 'weapon sweeps across aim');
}
for (let heading = 0; heading < 8; heading++) {
    const a = { ...actor(), facing: heading * Math.PI / 4, vx: 60 };
    for (let i = 0; i <= 36; i++) {
        a.swing = i === 0 ? 0 : Math.max(0, 0.26 - (i - 1) / 60);
        const frame = heroRigFrame(a, 'ranger', i / 60);
        const [x, y, z] = frame.arms[0][2], pull = 6 + 15 * frame.drawWeight;
        assert.ok(distance(frame.arms[1][2], [x + Math.sin(frame.bowYaw) * pull, y - Math.cos(frame.bowYaw) * pull, z]) < 0.01, 'drawing hand stays on string');
    }
}
for (const id of Object.keys(HERO_RIG_PROFILES)) {
    for (let heading = 0; heading < 8; heading++) {
        const a = actor(); a.facing = heading * Math.PI / 4;
        const snapshot = JSON.stringify(a), frame = heroRigFrame(a, id, 0);
        assert.strictEqual(heroRigFrame(a, id, 0), frame, 'paused poses are cached');
        assert.equal(JSON.stringify(a), snapshot, 'no rig data may enter combat/save objects');
        for (const chain of frame.legs) {
            const extension = distance(chain[0], chain[2]) / 41;
            assert.ok(extension > 0.96 && extension < 1, 'resting legs are nearly extended, not permanently crouched');
        }
        const head = projectHeroPoint(frame.body([0, 0, 64])), hips = projectHeroPoint(frame.body([0, 0, 31]));
        assert.ok(head[1] < hips[1] - 20, 'fixed-camera characters stay upright in every direction');
        const faces = buildHeroRigMesh(frame);
        assert.ok(faces.length > 200 && faces.length < 3000, 'bounded, genuinely volumetric mesh');
        assert.strictEqual(buildHeroRigMesh(frame), faces, 'reuse geometry during paused/repeated draws');
        const gilded = buildHeroRigMesh(frame, 'balanced', '#f4d27a');
        assert.ok(gilded.some((face, i) => face.color !== faces[i].color), `${id} mastery changes materials`);
        assert.strictEqual(buildHeroRigMesh(frame, 'balanced', '#f4d27a'), gilded);
        assert.deepEqual(buildHeroRigMesh(frame), faces, 'unequipping restores original materials and pose');
        const low = buildHeroRigMesh(frame, 'low'), high = buildHeroRigMesh(frame, 'high');
        assert.ok(low.length < faces.length && faces.length < high.length, 'detail tiers reduce polygon submission');
        const mobile = buildHeroRigMesh(frame, 'mobile');
        assert.ok(mobile.length > 150 && mobile.length < low.length, 'native-only detail reduces trim polygons while retaining volume');
        assert.ok(mobile.every(face => face.points.flat().every(Number.isFinite)), 'native geometry remains finite');
        assert.strictEqual(buildHeroRigMesh(frame, 'low'), low, 'each detail tier has its own cached mesh');
        for (let i = 0; i < faces.length; i++) {
            assert.ok(faces[i].points.flat().every(Number.isFinite));
            assert.ok(faces[i].points.every(p => Math.abs(p[0]) < 120 && p[1] > -140 && p[1] < 60), 'bounded silhouette');
            if (i) assert.ok(faces[i].depth >= faces[i - 1].depth, 'limbs and equipment use depth ordering');
        }
        const oldFeet = [null, null];
        for (let tick = 1; tick <= 90; tick++) {
            const dt = 1 / 60;
            a.vx = Math.cos(a.facing) * 120; a.vy = Math.sin(a.facing) * 120;
            a.x += a.vx * dt; a.y += a.vy * dt;
            const walk = heroRigFrame(a, id, (tick + 0.001) / 60);
            for (const [index, chain] of walk.legs.entries()) {
                assert.ok(Math.abs(distance(chain[0], chain[1]) - 20.5) < 1e-6);
                assert.ok(Math.abs(distance(chain[1], chain[2]) - 20.5) < 1e-6);
                const foot = walk.feet[index];
                if (foot.stance && oldFeet[index]?.stance) {
                    const change = distance(foot.planted, oldFeet[index].planted);
                    if (change < 10) assert.ok(change < 1e-8, 'stance feet stay planted in arena space');
                }
                assert.ok(distance(chain[2], foot.point) < 1.5, 'normal strides keep ankle on the requested contact point');
                if (tick > 30 && foot.stance) {
                    assert.ok(distance(chain[0], chain[2]) / 41 > 0.9, 'walking support legs extend instead of staying crouched');
                }
                oldFeet[index] = foot;
            }
            for (const chain of walk.arms) {
                assert.ok(Math.abs(distance(chain[0], chain[1]) - 12.5) < 1e-6);
                assert.ok(Math.abs(distance(chain[1], chain[2]) - 14) < 1e-6);
            }
        }
    }
    const a = actor(), reducedA = heroRigFrame(a, id, 1, true), reducedB = heroRigFrame(a, id, 9, true);
    assert.strictEqual(reducedA, reducedB, 'reduced-motion rig remains static');
    a.health = 0;
    assert.equal(heroRigFrame(a, id, 9, true).dead, true, 'defeat is selected even when time is frozen');
    for (const timer of ['swing', 'casting', 'guarding', 'rolling', 'potion']) {
        const subject = actor(); heroRigFrame(subject, id, 0); subject[timer] = 1;
        for (let tick = 1; tick <= 30; tick++) {
            const frame = heroRigFrame(subject, id, (tick + 0.001) / 60);
            assert.ok([...frame.arms, ...frame.legs].flat(2).every(Number.isFinite));
        }
    }
    const turning = actor(); turning.facing = -0.01;
    const attacking = actor();
    let previous = heroRigFrame(attacking, id, 0);
    attacking.swing = 0.3;
    for (let tick = 1; tick <= 62; tick++) {
        const current = heroRigFrame(attacking, id, tick / 60);
        assert.equal(current.time, tick / 60, 'integer 60 Hz ticks do not repeat');
        assert.ok(Math.abs(current.gripWeight - previous.gripWeight) < 0.25, `${id} grip blends between frames`);
        if (tick === 12) assert.equal(current.gripWeight, 1);
        if (id === 'ranger' && tick === 13) assert.equal(current.drawWeight, 1, 'arrow fully drawn');
        if (id === 'ranger' && tick === 20) {
            assert.equal(current.drawWeight, 0, 'string has released');
            assert.equal(current.gripWeight, 1, 'bow stays raised through release');
        }
        previous = current;
    }
    assert.ok(previous.gripWeight < 0.001, 'attack pose returns to ready stance');
    const before = heroRigFrame(turning, id, 0); turning.facing = 0.01;
    const after = heroRigFrame(turning, id, 1 / 60);
    assert.ok(Math.abs(after.yaw - before.yaw) < 0.1, 'turning across an angle wrap cannot flip the model');
    for (let heading = 0; heading < 8; heading++) for (let stop = 1; stop <= 60; stop++) {
        const subject = actor(); subject.facing = heading * Math.PI / 4;
        heroRigFrame(subject, id, 0);
        let last;
        for (let tick = 1; tick <= stop; tick++) {
            subject.vx = Math.cos(subject.facing) * 120; subject.vy = Math.sin(subject.facing) * 120;
            subject.x += subject.vx / 60; subject.y += subject.vy / 60;
            last = heroRigFrame(subject, id, (tick + 0.001) / 60);
        }
        subject.vx = subject.vy = 0;
        const stopped = heroRigFrame(subject, id, (stop + 1.001) / 60);
        for (let i = 0; i < 2; i++) {
            assert.ok(distance(stopped.feet[i].point, last.feet[i].point) < 4, 'stopping settles from the displayed foot, not an old stance point');
        }
        for (let tick = stop + 2; tick <= stop + 60; tick++) last = heroRigFrame(subject, id, (tick + 0.001) / 60);
        assert.ok(last.legs.every(chain => distance(chain[0], chain[2]) / 41 > 0.96), 'all stop phases settle upright');
    }
    const limited = actor(); limited.vx = 120;
    const first = heroRigFrame(limited, id, 0, false, 30);
    assert.strictEqual(heroRigFrame(limited, id, 1 / 60, false, 30), first, 'native articulated poses reuse alternate 60-Hz samples');
    assert.notStrictEqual(heroRigFrame(limited, id, 2 / 60, false, 30), first, 'native poses advance at 30 Hz');
    limited.swing = 1;
    assert.equal(heroRigFrame(limited, id, 3 / 60, false, 30).sample.action, 'attack', 'action edges bypass pose throttling');
}

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!fs.existsSync(edge)) console.log('SKIP: jointed hero browser checks require Microsoft Edge');
else {
    const assets = new URL('../../Path of Boredom.Game/wwwroot/', import.meta.url), imageRequests = [];
    async function checkBrowser() {
        const check = (v, message) => { if (!v) throw new Error(message); };
        const module = await import('./_content/PathOfBoredom.Game/js/arpg-hero-rig.js');
        const { drawHero, drawLootIcon, drawPickupAuras } = await import('./_content/PathOfBoredom.Game/js/arpg-graphics.js');
        const ctx = document.querySelector('canvas').getContext('2d');
        const powers = ['fury', 'haste', 'ward', 'magnet'];
        const entries = powers.map(key => ({ key, color: '#ff9677' }));
        const loot = new Set();
        for (const key of ['gold', 'health', 'flask', 'armor', 'upgrade', 'blade', 'bow', 'hammer', 'staff', ...powers]) {
            const kind = powers.includes(key) ? 'power' : ['blade', 'bow', 'hammer', 'staff'].includes(key) ? 'weapon' : key;
            const pickup = time => {
                ctx.clearRect(0, 0, 300, 240);
                drawLootIcon(ctx, { kind, x: 40, y: 40 }, '#ff9677', key, time, true, key);
                check(ctx.getTransform().isIdentity, 'pickup restores transform');
                return ctx.getImageData(20, 20, 40, 40).data.join(',');
            };
            const pixels = pickup(0);
            check(pixels === pickup(1), 'reduced pickup motion: ' + key);
            loot.add(pixels);
        }
        check(loot.size === 13, 'distinct pickup silhouettes with identical tint');
        const showPowers = (time, count = 4) => {
            ctx.clearRect(0, 0, 300, 240);
            for (const [index, key] of powers.entries()) {
                drawLootIcon(ctx, { kind: 'power', x: 50 + index * 50, y: 40 }, '#ff9677', 'bow', time, true, key);
            }
            drawPickupAuras(ctx, { x: 150, y: 150 }, entries, Object.fromEntries(powers.slice(0, count).map(key => [key, 1])), time, true);
            check(ctx.getTransform().isIdentity && ctx.globalAlpha === 1, 'aura restores context');
            return ctx.getImageData(0, 0, 300, 240).data;
        };
        const still = showPowers(0), later = showPowers(2);
        check(still.every((v, i) => v === later[i]), 'reduced motion freezes pickup effects');
        for (let n = 0; n <= 4; n++) {
            showPowers(0, n);
            const visible = (a, offset) => ctx.getImageData(150 + (46 + offset) * Math.cos(a) - 1, 150 + (32 + offset) * Math.sin(a) - 1, 3, 3).data.some(v => v);
            for (let i = 0; i < 72; i++) check(visible(i * Math.PI / 36, 0) === !!n, 'continuous centered ring');
            for (let i = 0; i < n; i++) check(visible((i + 0.5) * Math.PI / n, 5), 'front seal');
        }
        const render = (a, id, time, reduced = false, integrated = false, trim = '') => {
            ctx.clearRect(0, 0, 300, 240); ctx.save(); ctx.translate(150, 150);
            if (integrated) drawHero(ctx, a, { weaponType: { knight: 'blade', ranger: 'bow', warden: 'hammer', sorcerer: 'staff' }[id] }, 0, 0, time, reduced, trim);
            else check(module.drawHeroRig(ctx, a, id, time, reduced), 'jointed draw succeeds');
            ctx.restore(); return ctx.getImageData(0, 0, 300, 240).data;
        };
        const silhouettes = [];
        for (const id of ['knight', 'ranger', 'warden', 'sorcerer']) {
            const model = { health: 100, facing: 0 };
            const torso = trim => {
                render(model, id, 0, true, true, trim);
                return ctx.getImageData(112, 93, 76, 36).data.join(',');
            };
            const plain = torso('');
            const outline = trim => {
                render(model, id, 0, true, true, trim);
                const pixels = ctx.getImageData(80, 88, 140, 66).data;
                return pixels.filter((v, i) => i % 4 === 3).map(alpha => alpha > 128 ? 1 : 0).join('');
            };
            check(new Set(['', '#f4d27a', '#9fe3ff', '#ff8fb1'].map(outline)).size === 4, id + ' distinct mantle silhouettes');
            check(new Set([plain, torso('#f4d27a'), torso('#9fe3ff'), torso('#ff8fb1')]).size === 4, id + ' trim changes upper body');
            check(torso('') === plain, id + ' default trim restored');
            torso('#9fe3ff');
            check(ctx.getImageData(145, 166, 10, 8).data.some(v => v), 'mastery crest below feet');
            const views = [];
            for (let heading = 0; heading < 8; heading++) {
                const a = { health: 100, facing: heading * Math.PI / 4 };
                const snapshot = JSON.stringify(a), direct = render(a, id, 0);
                const integrated = render(a, id, 0, false, true);
                check(direct.every((v, i) => v === integrated[i]), 'shared renderer uses the volumetric rig');
                check(JSON.stringify(a) === snapshot, 'drawing never changes saves');
                const colors = new Set(); let visible = 0;
                for (let i = 0; i < direct.length; i += 4) if (direct[i + 3] > 128) {
                    visible++; colors.add(`${direct[i]},${direct[i + 1]},${direct[i + 2]}`);
                }
                check(visible > 250 && colors.size > 30, 'visible shaded volume, not an empty or flat silhouette');
                views.push([...direct].join(','));
            }
            check(new Set(views).size >= 7, 'distinct foreshortened views rather than mirrored paper cutouts');
            silhouettes.push(views[2]);
            for (const timer of ['vx', 'swing', 'casting', 'guarding', 'rolling', 'potion']) {
                const a = { health: 100, facing: Math.PI / 2 };
                const idle = render(a, id, 0); a[timer] = timer === 'vx' ? 100 : 1;
                render(a, id, 0.017);
                const moved = render(a, id, 0.25);
                check(idle.some((v, i) => v !== moved[i]), `articulated ${id}/${timer}`);
                const pause = render(a, id, 0.25);
                check(moved.every((v, i) => v === pause[i]), 'pause freezes geometry and cloth');
            }
            const a = { health: 100, vx: 100, facing: Math.PI / 2 };
            const reducedA = render(a, id, 2, true), reducedB = render(a, id, 9, true);
            check(reducedA.every((v, i) => v === reducedB[i]), 'reduced motion is static');
            a.health = 0;
            const dead = render(a, id, 9, true);
            check(dead.some((v, i) => v !== reducedB[i]), 'grounded defeat pose');
        }
        check(new Set(silhouettes).size === 4, 'four distinct class designs');
        const a = { health: 100, facing: Math.PI / 2 };
        const original = CanvasRenderingContext2D.prototype.stroke;
        let strokes = 0;
        CanvasRenderingContext2D.prototype.stroke = function (...args) { strokes++; return original.apply(this, args); };
        try {
            render(a, 'knight', 1);
            const first = strokes;
            check(first > 100, 'first pose rasterizes polygons');
            render(a, 'knight', 1);
            check(strokes === first, 'cached draw submits no mesh polygons');
            module.drawHeroRig(ctx, a, 'knight', 1, false, null, 'low');
            check(strokes > first, 'quality changes invalidate raster even while paused');
            const changed = strokes;
            module.drawHeroRig(ctx, a, 'knight', 1, false, null, 'low');
            check(strokes === changed, 'lower detail raster is reused');
            render(a, 'knight', 1.1);
            check(strokes > changed, 'animation invalidates raster');
        } finally { CanvasRenderingContext2D.prototype.stroke = original; }
        window.pobNativeApp = true;
        try {
            for (const id of ['knight', 'ranger', 'warden', 'sorcerer']) {
                for (let heading = 0; heading < 8; heading++) {
                    const pixels = render({ health: 100, facing: heading * Math.PI / 4 }, id, 0);
                    let visible = 0;
                    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 128) visible++;
                    check(visible > 250, 'native detail preserves a visible silhouette in every heading');
                }
                for (const timer of ['swing', 'casting', 'guarding', 'rolling', 'potion']) {
                    const subject = { health: 100, facing: Math.PI / 2 };
                    render(subject, id, 0);
                    subject[timer] = 1;
                    const pixels = render(subject, id, 0.25);
                    check(pixels.some((v, i) => i % 4 === 3 && v > 128), 'native action renders with bounded raster crop');
                }
            }
            const subject = { health: 100, vx: 120, facing: Math.PI / 2 };
            const widths = [];
            const originalDraw = ctx.drawImage.bind(ctx);
            ctx.drawImage = (image, ...args) => {
                check(args[2] === args[6] && args[3] === args[7], 'native raster stays 1x');
                widths.push(image.width); return originalDraw(image, ...args);
            };
            try {
                ctx.save(); ctx.scale(1.25, 1.25);
                module.drawHeroRig(ctx, subject, 'knight', 0, false);
                check(widths.at(-1) < 320, 'MAUI idle raster omits unused margins');
                const originalStroke = CanvasRenderingContext2D.prototype.stroke;
                let rebuilt = 0;
                CanvasRenderingContext2D.prototype.stroke = function (...args) { rebuilt++; return originalStroke.apply(this, args); };
                try {
                    subject.x = 2;
                    module.drawHeroRig(ctx, subject, 'knight', 1 / 60, false);
                    check(rebuilt === 0, 'MAUI moving actor can reuse a pose between articulated updates');
                    module.drawHeroRig(ctx, subject, 'knight', 2 / 60, false);
                    check(rebuilt > 100, 'MAUI articulated animation advances on the next pose sample');
                } finally { CanvasRenderingContext2D.prototype.stroke = originalStroke; }
                ctx.restore();
            } finally { ctx.drawImage = originalDraw; }
        } finally { window.pobNativeApp = false; }
        return 'PASS';
    }
    const prefix = '/nested/itch/';
    const html = `<html><body><canvas width="300" height="240"></canvas><pre id="result">WAIT</pre><script type="module">
        (${checkBrowser.toString()})().then(value => document.querySelector('#result').textContent = value)
        .catch(error => document.querySelector('#result').textContent = 'FAIL: ' + error.stack);</script></body></html>`;
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://localhost');
        if (/\.(png|svg)$/.test(url.pathname)) imageRequests.push(url.pathname);
        if (url.pathname === prefix) { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
        const start = `${prefix}_content/PathOfBoredom.Game/`, relative = url.pathname.slice(start.length), file = new URL(relative, assets);
        if (!url.pathname.startsWith(start) || !file.href.startsWith(assets.href) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
        res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const dom = await dumpBrowserDom(edge, ['--virtual-time-budget=12000', `http://127.0.0.1:${server.address().port}${prefix}`]);
        assert.ok(dom.includes('<pre id="result">PASS</pre>'), dom.slice(-5000));
        assert.equal(imageRequests.length, 0, 'volumetric heroes need no texture/PNG downloads');
    } finally { server.close(); }
}
console.log('PASS: four volumetric heroes, fixed camera/eight headings, joint constraints, foot planting, depth/lighting, all actions, pause, reduced motion, defeat, integration and unchanged save state');
