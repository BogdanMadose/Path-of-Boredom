import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

// Browser-native benchmark: node "Path of Boredom.Maui/tests/hero-rig.bench.mjs" [report.json]
const browser = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!fs.existsSync(browser)) throw new Error('Set BROWSER_PATH to a Chromium/Edge executable');
const assets = new URL('../../Path of Boredom.Game/wwwroot/', import.meta.url);
const encounter = process.argv[2] === '--hollow';
const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<canvas width="960" height="640"></canvas>'); return; }
    const file = new URL('.' + pathname, assets);
    if (!file.href.startsWith(assets.href) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', pathname.endsWith('.js') ? 'text/javascript' : pathname.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream');
    let source = fs.readFileSync(file);
    // Test-only exports: production API and animation loop remain untouched.
    if (pathname === '/js/arpg.js') source += '\nexport { render, makeFloor };';
    if (encounter) {
        if (pathname === '/js/arpg-engine.js') source += '\nexport { spawnWave, releaseWaveEnemy };';
        if (pathname === '/js/arpg-hero-rig.js') source += '\nexport { rasterized, colors, sphereVertices };';
        if (pathname === '/js/arpg-hero-svg.js') source += '\nexport { loaded, pending };';
        if (pathname === '/js/arpg-sprite-cache.js') source += '\nexport { cache };';
        if (pathname === '/js/arpg-graphics.js') source += '\nexport { sprites };';
        for (const name of ['drawHeroRig', 'drawHeroSvg', 'drawBossSvg', 'drawHero', 'drawBoss']) {
            const signature = `export function ${name}(`;
            if (!source.includes(signature)) continue;
            source = source.toString().replace(signature, `export function ${name}(...args) {
                const start = performance.now();
                const result = measured_${name}(...args);
                window.drawSample.${name} = { ms: performance.now() - start, result };
                return result;
            }\nfunction measured_${name}(`);
        }
    }
    res.end(source);
});
async function measureEncounter(id, native) {
    window.pobNativeApp = native;
    const [engine, runtime, campaign, rig, hero, boss, graphics, sprites] = await Promise.all(
        ['-engine', '', '-campaign', '-hero-rig', '-hero-svg', '-boss-svg', '-graphics', '-sprite-cache']
            .map(name => import('/js/arpg' + name + '.js')));
    const state = engine.startRun(() => .5, 'hard', id);
    state.resumeDelay = 0;
    state.enemies = []; state.spawnQueue = []; state.wave = 4;
    engine.spawnWave(state);
    const warden = [...state.enemies, ...state.spawnQueue].find(enemy => enemy.kind === 'boss');
    if (!warden || state.heroClass !== id || campaign.mapForWave(state.wave).id !== 'hollow') throw Error('Wrong encounter');
    state.enemies = []; state.spawnQueue = [];
    engine.releaseWaveEnemy(state, warden);
    for (const actor of [state.player, warden]) actor.health = actor.maxHealth = 1e9;
    const floor = runtime.makeFloor(campaign.mapForWave(state.wave));
    const canvas = document.querySelector('canvas'), scale = native ? 1 : 1.25;
    canvas.width = engine.WIDTH * scale; canvas.height = engine.HEIGHT * scale;
    const ctx = canvas.getContext('2d'); ctx.scale(scale, scale);
    const surfaces = list => {
        const unique = [...new Set(list)].filter(Boolean);
        return [unique.length, unique.reduce((sum, c) => sum + c.width * c.height * 4, 0)];
    };
    let artwork;
    const snapshot = () => ({ rig: surfaces([rig.rasterized.get(state.player)?.canvas]),
        boss: surfaces(artwork?.layers.flatMap(l => [l.image, l.flash]) || []),
        sprites: surfaces([...sprites.cache.values(), ...graphics.sprites.values()]),
        heroSvg: [hero.loaded.size, hero.pending.size], palettes: rig.colors.size, spheres: rig.sphereVertices.size });
    const caches = [snapshot()], samples = [], startup = [];
    let previous, start, ready, warm = 0;
    while (samples.length < 360) {
        const now = await new Promise(requestAnimationFrame);
        if (previous && now - previous < 15) continue;
        const interval = previous ? now - previous : 0; previous = now;
        const calls = window.drawSample = {};
        const t = performance.now(); start ??= t;
        engine.step(state, { x: Math.cos(state.time), y: Math.sin(state.time), attack: true, autoAttack: true }, interval ? interval / 1000 : 1 / 60);
        const draw = performance.now();
        runtime.render(ctx, floor, state);
        const end = performance.now();
        if (!calls.drawHeroRig?.result || calls.drawHeroSvg || !calls.drawBossSvg || state.status !== 'playing') throw Error(JSON.stringify({ calls, status: state.status }));
        const row = { hero: calls.drawHero.ms, boss: calls.drawBoss.ms, render: end - draw, work: end - t, interval };
        if (!ready) {
            if (end - start > 20000) throw Error('Warden not loaded');
            if (!calls.drawBossSvg.result) { startup.push(row); continue; }
            artwork = await boss.loadBossSvg('hollow');
            ready = { elapsed: end - start, ...row }; caches.push(snapshot());
        } else if (!calls.drawBossSvg.result) throw Error('Lost artwork');
        else if (++warm === 60) caches.push(snapshot());
        else if (warm > 60) samples.push(row);
    }
    caches.push(snapshot());
    const stats = Object.fromEntries(Object.keys(samples[0]).map(key => {
        const values = samples.map(row => row[key]).sort((a,b) => a-b);
        return [key, [values.reduce((a,b) => a+b) / values.length, values[180], values[342], values.at(-1)]];
    }));
    const coverage = c => {
        const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let used = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) used++;
        return used / (pixels.length / 4);
    };
    return { id, native, size: [canvas.width, canvas.height], first: startup[0], fallbackFrames: startup.length, ready, stats,
        over25: samples.filter(s => s.interval > 25).length, caches,
        bossCoverage: artwork.layers.reduce((sum,l) => sum + coverage(l.image), 0) / artwork.layers.length,
        heroCoverage: coverage(rig.rasterized.get(state.player).canvas) };
}
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-rig-bench-'));
const child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let socket;
try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; !fs.existsSync(portFile) && i < 200; i++) await new Promise(resolve => setTimeout(resolve, 100));
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
    const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let serial = 0;
    const pending = new Map(), events = [];
    socket.onmessage = event => {
        const message = JSON.parse(event.data);
        if (message.id) {
            const callback = pending.get(message.id); pending.delete(message.id);
            if (message.error) callback.reject(new Error(JSON.stringify(message.error))); else callback.resolve(message.result);
        } else events.push(message);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++serial; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
        const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
        return result.result.value;
    };
    await send('Page.enable');
    if (encounter) {
        console.log((await send('Browser.getVersion')).product, os.cpus()[0].model);
        const heroes = process.argv.includes('--knight-first') ? ['knight', 'ranger'] : ['ranger', 'knight'];
        console.log('Times in ms: mean, median, p95, max. Canvas caches: count, RGBA bytes at start, ready, +60, +420 frames.');
        for (const native of [false, true]) for (const id of heroes) {
            events.length = 0;
            await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?${id}-${native}` });
            while (!events.some(e => e.method === 'Page.loadEventFired')) await new Promise(resolve => setTimeout(resolve, 10));
            const result = await evaluate(`(${measureEncounter})('${id}',${native})`);
            console.log(JSON.stringify(result, (_, v) => typeof v === 'number' ? +v.toFixed(4) : v));
        }
    } else {
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await new Promise(resolve => setTimeout(resolve, 500));
    await evaluate(`(async () => {
        const rig = await import('/js/arpg-hero-rig.js');
        const graphics = await import('/js/arpg-graphics.js');
        const engine = await import('/js/arpg-engine.js');
        const runtime = await import('/js/arpg.js');
        const campaign = await import('/js/arpg-campaign.js');
        const boss = await import('/js/arpg-boss-svg.js');
        await boss.loadBossSvg('hollow');
        const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
        const stats = values => {
            const sorted = [...values].sort((a,b) => a-b);
            return { mean: values.reduce((a,b) => a+b,0)/values.length, p50: sorted[Math.floor(sorted.length*.5)], p95: sorted[Math.floor(sorted.length*.95)], max: sorted.at(-1) };
        };
        const actor = () => ({ health: 100, x: 0, y: 0, vx: 0, vy: 0, facing: Math.PI/2 });
        window.bench = async (mode, count = 180, id = 'knight', detail = 'balanced') => {
            const a = actor(), hero = { weaponType: {knight:'blade',ranger:'bow',warden:'hammer',sorcerer:'staff'}[id] };
            const stages = { pose: [], mesh: [], drawSubmit: [], canvasFlush: [], total: [] };
            let faces = 0;
            for (let i = -30; i < count; i++) {
                const tick = i + 30, time = mode === 'cached' || mode === 'reduced' ? 0 : (tick + .001)/60;
                if (mode === 'moving' || mode === 'action') { a.vx = 120; a.x += 2; a.facing = Math.sin(tick/60); }
                if (mode === 'action') a.swing = tick%30 === 0 ? 1 : Math.max(0, (a.swing||0)-1/60);
                ctx.clearRect(0,0,canvas.width,canvas.height); ctx.save(); ctx.translate(150,150);
                const t0 = performance.now();
                const frame = rig.heroRigFrame(a,id,time,mode === 'reduced'); const t1 = performance.now();
                faces = rig.buildHeroRigMesh(frame, detail).length; const t2 = performance.now();
                graphics.drawHero(ctx,a,hero,0,0,time,mode === 'reduced','',detail); const t3 = performance.now();
                ctx.restore();
                // Forces deferred Canvas work; includes readback overhead, not a pure GPU timer.
                ctx.getImageData(0,0,1,1); const t4 = performance.now();
                if (i >= 0) { stages.pose.push(t1-t0); stages.mesh.push(t2-t1); stages.drawSubmit.push(t3-t2); stages.canvasFlush.push(t4-t3); stages.total.push(t4-t0); }
                if (tick%30 === 0) await new Promise(resolve => setTimeout(resolve,0));
            }
            return { id, mode, detail, count, faces, ms: Object.fromEntries(Object.entries(stages).map(([k,v])=>[k,stats(v)])) };
        };
        window.nativeBench = async (id = 'knight', count = 180, native = true) => {
            window.pobNativeApp = native;
            const a = actor(), hero = { weaponType: {knight:'blade',ranger:'bow',warden:'hammer',sorcerer:'staff'}[id] };
            const submit = [], completion = [], total = [];
            try {
                for (let i = -30; i < count; i++) {
                    const tick = i + 30;
                    a.vx = 120; a.x += 2; a.facing = Math.sin(tick/60);
                    a.swing = tick%60 === 0 ? 1 : Math.max(0, (a.swing||0)-1/60);
                    ctx.setTransform(1.25,0,0,1.25,150,150);
                    ctx.clearRect(-120,-120,768,512);
                    const t0 = performance.now();
                    graphics.drawHero(ctx,a,hero,0,0,(tick+.001)/60,false);
                    const t1 = performance.now();
                    ctx.getImageData(0,0,1,1);
                    const t2 = performance.now();
                    if(i>=0) { submit.push(t1-t0); completion.push(t2-t1); total.push(t2-t0); }
                    if(tick%30===0) await new Promise(resolve=>setTimeout(resolve,0));
                }
                return { id, native, count, submitMs:stats(submit), canvasCompletionMs:stats(completion), totalMs:stats(total) };
            } finally { window.pobNativeApp = false; ctx.resetTransform(); }
        };
        window.loopBench = async (saver = false, count = 180, native = false) => {
            window.pobNativeApp = native;
            const state = engine.startRun(() => .5, 'hard', 'knight');
            state.resumeDelay = 0; state.player.maxHealth = state.player.health = 1e9;
            const floor = runtime.makeFloor(campaign.mapForWave(state.wave));
            const work = [], intervals = [], steps = [], draws = []; let last = 0, previous = 0, skipped = 0;
            const wallStart = performance.now();
            await new Promise(resolve => {
                const frame = now => {
                    if (last && now-last < (saver ? 31 : 15)) { skipped++; requestAnimationFrame(frame); return; }
                    const dt = last ? (now-last)/1000 : 0; last = now;
                    if (previous) intervals.push(now-previous); previous = now;
                    const t0 = performance.now(); engine.step(state,{x:1,y:0,attack:true,autoAttack:true},dt); const t1 = performance.now();
                    runtime.render(ctx,floor,state,49,{batterySaver:saver}); const t2 = performance.now();
                    steps.push(t1-t0); draws.push(t2-t1); work.push(t2-t0);
                    if (work.length < count) requestAnimationFrame(frame); else resolve();
                }; requestAnimationFrame(frame);
            });
            window.pobNativeApp = false;
            return { native, saver, count, enemies: state.enemies.length, elapsedMs: performance.now()-wallStart, skipped, effectiveFps: 1000/stats(intervals).mean, intervalsMs: stats(intervals), workMs: stats(work), stepMs: stats(steps), renderMs: stats(draws), over25ms: intervals.filter(v=>v>25).length };
        };
        window.bossBench = async () => {
            const a = { health:100, moving:true, combat:{pattern:1}, facing:0 }; const values=[];
            for(let i=0;i<180;i++) { ctx.clearRect(0,0,960,640); ctx.save(); ctx.translate(400,300); const t=performance.now(); boss.drawBossSvg(ctx,a,'hollow',i/60); ctx.restore(); ctx.getImageData(0,0,1,1); values.push(performance.now()-t); }
            return stats(values);
        };
    })()`);
    const report = { date: new Date().toISOString(), browser: await send('Browser.getVersion'), platform: `${os.platform()} ${os.arch()}`, cpu: os.cpus()[0].model, notes: 'Headless browser, real Canvas. 4x throttling is a CPU proxy, not phone/GPU/thermal validation. Allocation sampling and GC tracing are separate from timing. Arena loop uses actual step/render with production pacing but excludes host UI/audio.', workloads: [] };
    for (const rate of [1,4]) {
        await send('Emulation.setCPUThrottlingRate', { rate });
        const result = { cpuThrottle: rate, hero: [] };
        for (const mode of ['cached','reduced','idle','moving','action']) result.hero.push(await evaluate(`bench('${mode}')`));
        for (const id of ['ranger','warden','sorcerer']) result.hero.push(await evaluate(`bench('action',180,'${id}')`));
        result.detailComparison = [];
        for (const detail of ['high','balanced','low','mobile']) result.detailComparison.push(await evaluate(`bench('action',180,'knight','${detail}')`));
        result.bossMs = await evaluate('bossBench()');
        result.arena = [await evaluate('loopBench(false)'), await evaluate('loopBench(true)')];
        result.native = [];
        for (const id of ['knight','ranger','warden','sorcerer']) result.native.push(await evaluate(`nativeBench('${id}')`));
        result.nativeArena = [await evaluate('loopBench(false,180,true)'), await evaluate('loopBench(true,180,true)')];
        report.workloads.push(result);
    }
    await send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await send('Profiler.enable');
    await send('Profiler.start');
    await evaluate("nativeBench('knight',600)");
    const cpu = (await send('Profiler.stop')).profile;
    const nodes = new Map(cpu.nodes.map(node => [node.id, node]));
    const cpuTime = new Map();
    cpu.samples.forEach((id, i) => cpuTime.set(id, (cpuTime.get(id) || 0) + cpu.timeDeltas[i]));
    report.cpuHotspots = [...cpuTime].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([id,us])=>({function:nodes.get(id).callFrame, selfMs:us/1000}));
    report.memory = [];
    for (const mode of ['cached','moving','action','nativeBaseline','native']) {
        await send('HeapProfiler.collectGarbage');
        const before = await send('Runtime.getHeapUsage');
        await send('HeapProfiler.startSampling', { samplingInterval: 32768, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
        events.length = 0;
        await send('Tracing.start', { categories: 'v8,disabled-by-default-v8.gc', transferMode: 'ReportEvents' });
        const expression = mode === 'native' || mode === 'nativeBaseline'
            ? `nativeBench('knight',600,${mode === 'native'})` : `bench('${mode}',600)`;
        await evaluate(expression);
        await send('Tracing.end');
        for (let i=0; !events.some(e=>e.method==='Tracing.tracingComplete') && i<100; i++) await new Promise(resolve=>setTimeout(resolve,50));
        const sampling = await send('HeapProfiler.stopSampling');
        const after = await send('Runtime.getHeapUsage');
        await send('HeapProfiler.collectGarbage');
        const retained = await send('Runtime.getHeapUsage');
        const byFunction = {};
        const visit = node => { if(node.selfSize) { const key = node.callFrame.functionName + ' @ ' + node.callFrame.url; byFunction[key]=(byFunction[key]||0)+node.selfSize; } node.children.forEach(visit); }; visit(sampling.profile.head);
        const gc = events.filter(e=>e.method==='Tracing.dataCollected').flatMap(e=>e.params.value).filter(e=>e.ph==='X' && /^V8.GC_(SCAVENGER|MARK_COMPACTOR)$/.test(e.name));
        report.memory.push({ mode, frames:630, sampledBytes: Object.values(byFunction).reduce((a,b)=>a+b,0), before, after, retained, gcCount:gc.length, gcMs:gc.reduce((s,e)=>s+(e.dur||0),0)/1000, topAllocators:Object.entries(byFunction).sort((a,b)=>b[1]-a[1]).slice(0,12) });
    }
    const output = process.argv[2] || '.copilot-validation/hero-rig-benchmark.json';
    fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output,JSON.stringify(report,null,2));
    console.log(JSON.stringify(report,null,2));
    }
} finally {
    socket?.close();
    if (process.platform === 'win32') spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'}); else child.kill();
    server.close();
    try { fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100}); } catch { /* Browser shutdown may retain locks briefly. */ }
}
