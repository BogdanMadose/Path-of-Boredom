import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import { dumpBrowserDom } from './browser-dom.mjs';

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const modules = new URL('../../Path of Boredom.Game/wwwroot/js/', import.meta.url);

async function checkArt() {
    const { MAPS } = await import('/arpg-campaign.js');
    const { drawAtmosphere } = await import('/arpg-graphics.js');
    const { drawBossProjectile } = await import('/arpg-boss-patterns.js');
    const { drawEnemyBolt, drawWavefront, positionArrow, drawFlightShadow } = await import('/arpg-combat-art.js');
    const { paintFloorDebris, drawRamparts, drawSlowTerrain, drawHazardTerrain } = await import('/arpg-ground.js');
    const { arenaCamera, VIEW_WIDTH, VIEW_HEIGHT } = await import('/arpg-arena-camera.js');
    const { WIDTH, HEIGHT, MARGIN } = await import('/arpg-arena-geometry.js');
    const { drawClassSkillEffect } = await import('/arpg-skill-effects.js');
    const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const render = draw => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        draw();
        check(ctx.getTransform().isIdentity && ctx.globalAlpha === 1, 'canvas state leaked');
        return canvas.toDataURL();
    };
    const arc = (progress, reduced = false, degrees = 80) => render(() => drawClassSkillEffect(ctx, {
        heroClass: 'knight', skill: 'reap', x: 240, y: 160, radius: 120, angle: 0,
        arc: degrees * Math.PI / 180, color: '#ef8065'
    }, progress, reduced));
    const early = arc(0.08), middle = arc(0.32), complete = arc(0.7);
    check(new Set([early, middle, complete]).size === 3, 'Execution Arc reveals progressively');
    check(arc(0.1, true) === complete && arc(0.9, true) === complete, 'static reduced arc');
    check(ctx.getImageData(349, 160, 1, 1).data[3] > 0, 'visible crescent inside reach');
    check(ctx.getImageData(240, 270, 1, 1).data[3] === 0, 'base slash respects the cone');
    arc(0.7, false, 105);
    check(ctx.getImageData(240, 270, 1, 1).data[3] > 0, 'upgraded slash extends past 90 degrees');
    const bolts = new Set(), floors = new Set();
    const beds = new Set();
    const player = { x: 100, y: 160 }, grip = [18, -34];
    for (const distance of [0, 140]) {
        const shot = { x: player.x + distance, y: player.y, vx: 780, vy: 0 };
        render(() => {
            ctx.save(); drawFlightShadow(ctx, shot, 10); positionArrow(ctx, shot, player, grip);
            const pose = ctx.getTransform();
            check(pose.f === (distance ? 140 : 126) && pose.e === (distance ? 240 : 132), 'arrow launch and flight');
            ctx.restore();
        });
        check(ctx.getImageData(shot.x, shot.y, 1, 1).data[3] > 0, 'missing ground shadow');
    }
    render(() => drawClassSkillEffect(ctx, { heroClass: 'sorcerer', skill: 'attack', x: 100, y: 160,
        radius: 160, angle: 0, color: '#ddbaff' }, 0.4, false));
    check(ctx.getImageData(260, 141, 1, 1).data[3] > 0, 'raised spell impact');
    for (const heroClass of ['knight', 'ranger', 'sorcerer', 'warden']) {
        const spell = { heroClass, skill: 'nova', x: 240, y: 160, radius: 96, color: '#eb7766' };
        const variants = ['', '#f4d27a', '#9fe3ff', '#ff8fb1'].map(trim =>
            render(() => drawClassSkillEffect(ctx, spell, 0.45, false, trim)));
        check(new Set(variants).size === 4, `${heroClass} cosmetic skill accents`);
        check(spell.color === '#eb7766', 'cosmetics must not change the source effect');
        for (const skill of ['guard', 'chain', 'frost', 'meteor', 'burst', 'nova', 'siphon', 'nullwave', 'reap']) {
            const item = { heroClass, skill, x: 240, y: 160, radius: 96, color: '#eb7766' };
            const frame = (p, reduced) => render(() => drawClassSkillEffect(ctx, item, p, reduced));
            check(frame(0.12) !== frame(0.54), `${heroClass} ${skill} static`);
            check(frame(0.12, true) === frame(0.54, true), `${heroClass} ${skill} reduced motion`);
        }
    }
    for (const style of ['quake', 'splash', 'fire', 'ice', 'rune', 'void', 'arrow']) {
        const wave = (p, width = 0) => render(() => {
            ctx.save(); ctx.translate(240, 160);
            drawWavefront(ctx, style, '#f46', '#fff', 110, p, Math.PI, width ? 0 : 45, width);
            ctx.restore();
        });
        check(wave(0.1) !== wave(0.4), `${style} impact progress`);
        check(!ctx.getImageData(215, 135, 50, 50).data.some(Boolean), `${style} obscures safe center`);
        check(wave(0.1, 32) !== wave(0.4, 32), `${style} lane progress`);
        check(!ctx.getImageData(240, 178, 115, 22).data.some(Boolean), `${style} lane spill`);
    }
    for (const [index, map] of MAPS.entries()) {
        for (const x of [MARGIN, WIDTH - MARGIN]) for (const y of [MARGIN, HEIGHT - MARGIN]) {
            const camera = arenaCamera({ x, y }, 80, false, 0.16);
            render(() => {
                ctx.save(); ctx.scale(canvas.width / VIEW_WIDTH, canvas.height / VIEW_HEIGHT);
                ctx.translate(camera.x, camera.y); ctx.scale(camera.zoom, camera.zoom);
                drawRamparts(ctx, map, WIDTH, HEIGHT, camera, VIEW_WIDTH, VIEW_HEIGHT);
                ctx.restore();
            });
            const opaque = (u, v) => ctx.getImageData(u, v, 1, 1).data[3] === 255;
            const side = x === MARGIN ? 1 : 478, end = y === MARGIN ? 41 : 318;
            check(opaque(side, end) && opaque(side, 180) && opaque(240, end), `${map.id} exposed arena edge`);
            check(!opaque(240, 180), 'wall covers playfield');
        }
        if (['fire', 'storm', 'void'].includes(map.hazard)) {
            const pool = { x: 240, y: 160, radius: 80 };
            const terrain = (phase, time) => render(() => drawHazardTerrain(ctx, map, pool, phase, time, false));
            const idle = terrain(1, 0);
            beds.add(idle);
            check(idle === terrain(1, 2), 'dormant surface changed');
            check(new Set([idle, terrain(2, 0), terrain(3, 0), terrain(4, 0)]).size === 4, 'hazard phases indistinguishable');
            check(terrain(4, 0) !== terrain(4, 0.25), 'active terrain frozen');
        }
        if (map.hazard === 'slow') {
            for (const radius of [48, 100]) {
                const terrain = () => render(() => drawSlowTerrain(ctx, map, { x: 240, y: 160, radius }, false));
                check(terrain() === terrain(), 'terrain cache changed');
                const alpha = dx => ctx.getImageData(240 + dx, 160, 1, 1).data[3];
                check(alpha(0) && alpha(radius - 1) && !alpha(radius + 15), 'shoreline does not match slow radius');
            }
        }
        const scatter = () => render(() => paintFloorDebris(ctx, map, 480, 320));
        const debris = scatter();
        check(debris === scatter(), `${map.id} debris changes on reload`);
        check(ctx.getImageData(60, 60, 360, 200).data.some(v => v), `${map.id} empty interior`);
        floors.add(debris);
        const scene = (time, reduced) => render(() => drawAtmosphere(ctx, map, time, reduced, 480, 320));
        const still = scene(0, true);
        check(still === scene(2, true), `${map.id} reduced atmosphere moves`);
        check(still !== scene(1, false), `${map.id} frozen atmosphere`);
        const edge = ctx.getImageData(0, 0, 44, 320).data;
        check(edge.filter((v, i) => i % 4 === 3 && v > 100).length > 90, `${map.id} missing wall details`);
        const bolt = { x: 140, y: 100, vx: 55, vy: 30, boss: index + 1 };
        const shot = time => render(() => drawBossProjectile(ctx, bolt, time, false, true));
        const image = shot(0);
        check(image === shot(2), `${map.id} reduced projectile spins`);
        bolts.add(image);
    }
    check(bolts.size === MAPS.length, 'boss bolts have distinct silhouettes or palettes');
    check(floors.size === MAPS.length, 'realm-specific floor scatter');
    check(beds.size === 3, 'distinct fire, storm and void terrain');
    for (const lite of [true, false]) {
        render(() => drawEnemyBolt(ctx, { x: 120, y: 80, vx: 1, vy: 0 }, lite));
        check(ctx.getImageData(120, 80, 1, 1).data[3] === 255, 'missing projectile core');
        check(ctx.getImageData(100, 80, 1, 1).data[3] > 0, 'missing trail');
    }
}

test('realm floor details, atmosphere, Execution Arc and projectile rendering', { skip: !fs.existsSync(edge) }, async () => {
    const server = http.createServer((req, res) => {
        if (req.url === '/') {
            res.setHeader('Content-Type', 'text/html');
            res.end(`<body><canvas width="480" height="320"></canvas><script type="module">
                (${checkArt.toString()})().then(() => document.body.dataset.result = 'PASS')
                    .catch(error => document.body.dataset.result = error.message);
            </script></body>`);
            return;
        }
        if (!/^\/arpg-[a-z-]+\.js$/.test(req.url)) { res.writeHead(404); res.end(); return; }
        const file = new URL(req.url.slice(1), modules);
        if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
        res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const dom = await dumpBrowserDom(edge, ['--virtual-time-budget=5000', `http://127.0.0.1:${server.address().port}/`]);
        assert.equal(dom.match(/data-result="([^"]*)"/)?.[1], 'PASS');
    } finally { server.close(); }
});
