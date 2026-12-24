import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import { dumpBrowserDom } from './browser-dom.mjs';
import { RELICS, RELIC_KEYS } from '../../Path of Boredom.Game/wwwroot/js/arpg-relics.js';

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const game = new URL('../../Path of Boredom.Game/', import.meta.url);
const art = ['button-frame', 'panel-frame', 'ember-gem', 'wing-divider', 'ember-gate', 'class-lock',
    'knight-portrait', 'ranger-portrait', 'warden-portrait', 'sorcerer-portrait', 'action-rim', 'compass-ring',
    'oath-frame', 'branch-seal', 'mastery-medal', 'achievement-badge',
    'dawn-crest', 'fallen-crest', 'watch-crest', 'cloud-seal'];
const upgrades = ['forge/area', 'forge/armor', 'forge/critical', 'forge/heart', 'forge/recovery', 'forge/ruin',
    'forge/weapon', 'boons/fortune', 'boons/harvest', 'boons/siphon', 'boons/stride'];

test('shared UI frames load under a nested host without changing control dimensions', { skip: !fs.existsSync(edge) }, async () => {
    const base = fs.readFileSync(new URL('Components/Pages/Home.razor.css', game), 'utf8');
    const client = fs.readFileSync(new URL('wwwroot/js/arpg.js', game), 'utf8');
    const codex = client.slice(client.indexOf('let renderedRelicCodexSignature'), client.indexOf('function renderRunRelicSummary()'));
    const mobile = fs.readFileSync(new URL('../wwwroot/css/mobile-menu.css', import.meta.url), 'utf8').replaceAll('@media (pointer: coarse)', '@media all');
    const page = `<style>${base}\n${mobile}</style><body class="mobile-shell">
        <div class="arpg"><div class="main-menu"><div class="main-menu-card"><button class="quiet-button">Options</button>
        <button class="ember-button">Continue</button><button class="quiet-button" disabled>Locked</button>
        <button class="quiet-button" data-main-play>Play</button></div></div>
        <div id="boot-splash" class="boot"><div class="boot-ember"></div><h1>Path of Boredom</h1></div>
        <div class="setup-overlay"><div class="class-gallery">
            <button data-portrait="knight"></button><button data-portrait="ranger"></button>
            <button data-portrait="warden" disabled></button><button data-portrait="sorcerer" disabled></button>
        </div></div></div>
        <div class="arpg" data-canvas-hud="on" data-game-status="playing">
            <div class="hud-skills"><span style="--cooldown-turn:.5turn">2.1</span></div>
            <div class="joystick-visible"><div class="joystick-base" style="width:96px;height:96px"></div></div>
            <div class="skill-bar"><button data-skill="dodge">Dodge</button></div>
        </div>
        <div class="arpg">
            <div class="forge-grid"><button data-upgrade="weapon" style="--rank-fill:42%">Sunsteel</button></div>
            <div class="level-card-grid"><button class="level-card stacking-oath" data-card-id="fortune">Fortune</button></div>
            <div class="skill-tree" data-hero-class="knight"><div class="skill-tree-map"></div></div>
            <section id="collection"><p data-codex-hint></p><div data-relic-codex></div></section>
            <div class="ember-camp"><div class="camp-mastery-row" data-portrait="ranger" data-unlocked="true"><strong>Mastery</strong></div></div>
            <div class="achievement-entry" data-unlocked="true">Earned</div>
            ${upgrades.map(asset => `<img alt="" width="32" height="32" src="/game/images/${asset}.svg">`).join('')}
        </div>
        <div class="arpg">
            <div class="mm-pause-card"><div class="mm-pause-emblem"></div><button class="mm-resume">Resume</button></div>
            <div class="options-panel"><button class="mm-subtab" aria-selected="true">Sound</button></div>
            <div class="mm-account-body"><section class="account-intro"><h3>Account</h3></section>
                <button class="mm-pause-option mm-apple">Apple</button><button class="mm-pause-option mm-danger">Delete</button></div>
        </div>
        <div class="arpg" data-game-status="won"><div data-run-menu><h2 data-overlay-title>Victory</h2></div></div>
        <div class="arpg" data-game-status="dead"><div data-run-menu><h2 data-overlay-title>Defeat</h2></div></div>
        <main class="rankings"><section class="class-board" data-hero-class="warden"><div class="class-heading">Warden</div>
            <article class="ranking-card current">You</article><article class="ranking-card">Other</article></section></main>
        <script>
        const [play, resume, locked] = document.querySelectorAll('button');
        const root = document.querySelector('#collection'), state = { runRelics: [] };
        const RELICS = ${JSON.stringify(RELICS)}, RELIC_KEYS = Object.keys(RELICS);
        ${codex}
        renderRelicCodex();
        const dodge = document.querySelector('[data-skill="dodge"]');
        const background = selector => getComputedStyle(document.querySelector(selector)).backgroundImage;
        const apple = background('.mm-apple');
        const size = () => [play, resume, locked, dodge].map(b => b.offsetWidth + ':' + b.offsetHeight).join();
        const before = size(), sheet = document.createElement('link');
        sheet.rel = 'stylesheet'; sheet.href = '/game/css/desktop-shell.css';
        sheet.onload = async () => {
            await Promise.all(Array.from(document.images, image => image.decode()));
            const fail = message => { document.body.dataset.result = message; };
            if (background('[data-main-play]').includes('ember-gem')) return fail('play-gem');
            if (!background('#boot-splash').includes('ember-gate.svg') || !background('.boot-ember').includes('dawn-crest.svg')) return fail('loading');
            if (!background('.main-menu').includes('ember-gate.svg')) return fail('menu');
            if (!background('[data-game-status="won"] h2').includes('dawn-crest.svg')) return fail('victory');
            if (!background('[data-game-status="dead"] h2').includes('fallen-crest.svg')) return fail('defeat');
            if (!background('.mm-pause-emblem').includes('watch-crest.svg')) return fail('pause');
            if (!background('.account-intro').includes('cloud-seal.svg')) return fail('cloud');
            if (background('.mm-apple') !== apple) return fail('apple');
            if (background('.mm-danger') === background('.mm-resume')) return fail('danger');
            if (!background('.class-heading').includes('warden-portrait.svg')) return fail('portrait');
            if (background('.ranking-card.current') === background('.ranking-card:not(.current)')) return fail('ranking');
            const tab = document.querySelector('.mm-subtab'), selected = background('.mm-subtab');
            tab.setAttribute('aria-selected', 'false');
            if (background('.mm-subtab') === selected) return fail('settings');
            fail('previous-art');
            if (root.querySelector('[data-relic]') || !getComputedStyle(root.querySelector('b'), '::before').backgroundImage.includes('class-lock.svg')) return;
            state.runRelics = RELIC_KEYS;
            renderRelicCodex();
            for (const key of RELIC_KEYS) {
                const title = root.querySelector('[data-relic="' + key + '"] b');
                if (title.textContent !== RELICS[key].name || !getComputedStyle(title, '::before').backgroundImage.includes(key + '.svg')) return;
            }
            if (!getComputedStyle(document.querySelector('.camp-mastery-row strong'), '::before').backgroundImage.includes('mastery-medal.svg')) return;
            const forge = getComputedStyle(document.querySelector('[data-upgrade]'));
            if (!forge.borderImageSource.includes('oath-frame.svg') || !forge.backgroundImage.includes('42%')) return;
            if (getComputedStyle(document.querySelector('.stacking-oath')).backgroundSize.includes('3px')) return;
            if (!getComputedStyle(document.querySelector('.skill-tree-map')).backgroundImage.includes('branch-seal.svg')) return;
            const style = getComputedStyle(play), normal = style.backgroundImage;
            const panel = getComputedStyle(play.parentElement);
            const strip = document.querySelector('.hud-skills');
            if (getComputedStyle(strip).pointerEvents !== 'none' || getComputedStyle(strip).display !== 'flex') return;
            if (!getComputedStyle(strip.firstElementChild, '::before').backgroundImage.includes('conic-gradient')) return;
            strip.parentElement.dataset.gameStatus = 'paused';
            if (getComputedStyle(strip).display !== 'none') return;
            if (!getComputedStyle(dodge).backgroundImage.includes('action-rim.svg')) return;
            play.setAttribute('aria-expanded', 'true');
            if (before === size() && style.borderImageSource.includes('button-frame.svg') &&
                panel.borderImageSource.includes('panel-frame.svg') && panel.backgroundImage.includes('ember-gem.svg') &&
                panel.backgroundImage.includes('wing-divider.svg') && normal !== style.backgroundImage &&
                getComputedStyle(locked).borderImageSource === 'none') document.body.dataset.result = 'PASS';
        };
        document.head.append(sheet);
        </script>`;
    const assets = new Map(art.map(name => [`/game/images/ui/${name}.svg`, new URL(`wwwroot/images/ui/${name}.svg`, game)]));
    for (const key of RELIC_KEYS) assets.set(`/game/images/relics/${key}.svg`, new URL(`wwwroot/images/relics/${key}.svg`, game));
    for (const asset of upgrades) assets.set(`/game/images/${asset}.svg`, new URL(`wwwroot/images/${asset}.svg`, game));
    assets.set('/game/css/desktop-shell.css', new URL('wwwroot/css/desktop-shell.css', game));
    const loaded = new Set();
    const server = http.createServer((req, res) => {
        if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end(page); return; }
        if (!assets.has(req.url)) { res.writeHead(404); res.end(); return; }
        loaded.add(req.url);
        res.setHeader('Content-Type', req.url.endsWith('.css') ? 'text/css' : 'image/svg+xml');
        res.end(fs.readFileSync(assets.get(req.url)));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const dom = await dumpBrowserDom(edge, ['--window-size=1024,768', '--virtual-time-budget=3000', `http://127.0.0.1:${server.address().port}/`]);
        assert.equal(dom.match(/data-result="([^" ]+)"/)?.[1], 'PASS');
        assert.deepEqual(loaded, new Set(assets.keys()));
    } finally { server.close(); }
});
