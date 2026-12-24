import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { dumpBrowserDom } from './browser-dom.mjs';
import { ENEMY_KINDS } from '../../Path of Boredom.Game/wwwroot/js/arpg-campaign.js';

const assets = new URL('../../Path of Boredom.Game/wwwroot/', import.meta.url);
const kinds = ENEMY_KINDS.filter(kind => kind !== 'boss');
for (const kind of kinds) {
    const svg = fs.readFileSync(new URL(`images/sprites/enemies/${kind}/${kind}.svg`, assets), 'utf8');
    assert.ok(svg.match(/data-layer=/g).length >= 5);
    assert.doesNotMatch(svg, /<image\b|<script\b/);
}

async function checkBrowser(kinds) {
    const { drawMob } = await import('./js/arpg-mob-art.js');
    const { loadMobSvg } = await import('./js/arpg-mob-svg.js');
    const ctx = document.querySelector('canvas').getContext('2d');
    for (const kind of kinds) {
        const pending = loadMobSvg(kind), art = await pending;
        if (!art || pending !== loadMobSvg(kind)) throw Error(`${kind} missing cached art`);
        const draw = ctx.drawImage.bind(ctx);
        const render = (props, time = 0, reduced = false, stride = 0, facing = 0) => {
            const actor = { kind, ...props }, inputs = [];
            ctx.drawImage = (image, ...args) => { inputs.push(image); draw(image, ...args); };
            ctx.clearRect(0, 0, 160, 160); ctx.save(); ctx.translate(80, 80);
            drawMob(ctx, actor, facing, stride, 0, time, reduced);
            ctx.restore();
            if (inputs.length !== art.layers.length || inputs.some((image, i) => image !== art.layers[i][actor.flash ? 'flash' : 'image'])) throw Error(`${kind} wrong artwork`);
            const rgba = ctx.getImageData(0, 0, 160, 160).data;
            if (rgba.filter((v, i) => i % 4 === 3 && v > 128).length < 400) throw Error(`${kind} empty`);
            return ctx.canvas.toDataURL();
        };
        const idle = render({});
        const charger = kind === 'lancer' || kind === 'reaver';
        const attack = render(charger ? { charging: 0.2, chargeX: 1, chargeY: 0 }
            : kind === 'bomber' ? { winding: 0.02 } : { attackWindup: 0.02 });
        if (idle === attack || idle === render({ flash: 1 })) throw Error(`${kind} missing attack or flash`);
        if (charger && attack === render({ winding: 0.02, chargeX: 1, chargeY: 0 })) throw Error(`${kind} missing anticipation`);
        if (kind === 'reaver') {
            const launch = render({ charging: 0.45, chargeX: 1, chargeY: 0 });
            const transition = render({ charging: 0.4, chargeX: 1, chargeY: 0 });
            if (transition === launch || transition === attack) throw Error('Reaver charge must blend into its lunge');
        }
        if (kind === 'bomber') {
            const halfway = render({ winding: 0.55 }, 0, true);
            if (halfway === idle || halfway === attack || halfway !== render({ winding: 0.55 }, 1, true)) throw Error('Bomber fuse countdown');
        }
        if (kind === 'artillerist' || kind === 'duelist' || kind === 'brute') {
            const early = render({ attackWindup: kind === 'artillerist' ? 0.8 : kind === 'brute' ? 0.62 : 0.56 });
            if (early === idle || early === attack) throw Error(`${kind} missing early windup`);
        }
        if (kind === 'runner') {
            if (render({}, 0, false, 1) === render({}, 0, false, -1)) throw Error('Runner stride must alternate');
            if (idle === render({}, 0, false, 0, Math.PI / 2)) throw Error('Runner must face its target');
        }
        if (kind === 'wisp') {
            if (idle === render({}, 0.5)) throw Error('Wisp should hover');
            if (idle !== render({}, 0, false, 0, Math.PI)) throw Error('Wisp should remain upright');
        }
        if (['summoner', 'cantor', 'artillerist', 'duelist', 'hexer', 'husk', 'brute', 'wisp', 'runner'].includes(kind)) {
            const recovery = render({ swing: 0.15 });
            if (recovery === idle || recovery === attack) throw Error(`${kind} missing attack recovery`);
        }
        if (render({}, 0, true) !== render({}, 1, true)) throw Error(`${kind} reduced motion`);
        ctx.drawImage = draw;
    }
}

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (fs.existsSync(edge)) {
    const server = http.createServer((req, res) => {
        if (req.url === '/') {
            res.setHeader('Content-Type', 'text/html');
            res.end(`<body><canvas width="160" height="160"></canvas><script type="module">
                (${checkBrowser.toString()})(${JSON.stringify(kinds)}).then(() => document.body.dataset.result = 'PASS')
                    .catch(error => document.body.dataset.result = error.message);
            </script></body>`);
            return;
        }
        const file = new URL(req.url.slice(1), assets);
        if (!file.href.startsWith(assets.href) || !/\.(js|svg)$/.test(file.href) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
        res.setHeader('Content-Type', file.href.endsWith('.js') ? 'text/javascript' : 'image/svg+xml');
        res.end(fs.readFileSync(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const dom = await dumpBrowserDom(edge, ['--virtual-time-budget=10000', `http://127.0.0.1:${server.address().port}/`]);
        assert.equal(dom.match(/data-result="([^"]*)"/)?.[1], 'PASS');
        console.log(`PASS: ${kinds.length} cached enemy SVGs, integrated attacks, flashes and reduced motion`);
    } finally { server.close(); }
} else console.log('SKIP: browser checks require Microsoft Edge');
