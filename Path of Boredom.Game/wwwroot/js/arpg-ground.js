// Per-stage ground textures, painted once into the cached floor canvas. Each act gets its own
// surface so the six stages read as different places instead of one recoloured brick floor.
const shift = (tint, amount) => `rgb(${tint.map(channel => Math.max(0, Math.min(255, channel + amount))).join(",")})`;

const ramparts = new Map();
const overhang = 80, lip = 22;

function makeRampart(map, length) {
    const strip = document.createElement('canvas');
    strip.width = length + 2 * overhang;
    strip.height = overhang + lip;
    const ctx = strip.getContext('2d');
    ctx.fillStyle = '#10151c'; ctx.fillRect(0, 0, strip.width, strip.height);
    for (let row = 0; row < 4; row++) {
        const y = row * 26;
        for (let x = row % 2 ? -36 : 0; x < strip.width; x += 72) {
            ctx.fillStyle = shift(map.tint, 10 + row * 4 + Math.round(6 * Math.sin(x + y)));
            ctx.fillRect(x + 1, y, 70, 24);
            ctx.fillStyle = '#ffedcb30'; ctx.fillRect(x + 2, y + 1, 68, 2);
            ctx.fillStyle = '#090e155c'; ctx.fillRect(x + 1, y + 19, 70, 5);
            ctx.strokeStyle = '#060c123d'; ctx.beginPath(); ctx.moveTo(x + 14, y + 2);
            ctx.lineTo(x + 23, y + 10); ctx.lineTo(x + 20, y + 15); ctx.stroke();
        }
    }
    const shade = ctx.createLinearGradient(0, 0, 0, strip.height);
    shade.addColorStop(0, '#040916cc'); shade.addColorStop(0.74, '#10182518'); shade.addColorStop(1, '#05080e88');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, strip.width, strip.height);
    ctx.fillStyle = map.accent + '80'; ctx.fillRect(0, 76, strip.width, 2);
    for (let x = overhang + 72; x < strip.width; x += 144) {
        ctx.save(); ctx.translate(x, 68);
        ctx.fillStyle = '#111920'; ctx.fillRect(-18, -55, 36, 83);
        ctx.fillStyle = shift(map.tint, 25); ctx.fillRect(-14, -53, 28, 76);
        ctx.fillStyle = '#131a21'; ctx.fillRect(-10, -42, 20, 50);
        ctx.fillStyle = '#aa8653'; ctx.fillRect(-16, -23, 32, 3); ctx.fillRect(-16, 16, 32, 3);
        const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
        halo.addColorStop(0, map.accent + 'c0'); halo.addColorStop(1, map.accent + '00');
        ctx.fillStyle = halo; ctx.fillRect(-46, -46, 92, 92);
        ctx.rotate(Math.PI / 4); ctx.fillStyle = '#201b20'; ctx.fillRect(-11, -11, 22, 22);
        ctx.fillStyle = map.accent; ctx.fillRect(-8, -8, 16, 16);
        ctx.fillStyle = '#fff7dc'; ctx.fillRect(-4, -4, 8, 8); ctx.restore();
    }
    return strip;
}

export function drawRamparts(ctx, map, width, height, camera, viewWidth, viewHeight) {
    const { x, y, zoom, top } = camera;
    const left = x + lip * zoom > 0, right = x + (width - lip) * zoom < viewWidth;
    const north = y + lip * zoom > top, south = y + (height - lip) * zoom < viewHeight;
    if (!left && !right && !north && !south) return;
    if (!ramparts.has(map.id)) ramparts.set(map.id, makeRampart(map, Math.max(width, height)));
    const strip = ramparts.get(map.id);
    function wall(px, py, angle, length) {
        ctx.save(); ctx.translate(px, py); ctx.rotate(angle);
        const span = length + 2 * overhang;
        ctx.drawImage(strip, 0, 0, span, strip.height, -overhang, -overhang, span, strip.height);
        ctx.restore();
    }
    if (left) wall(0, height, -Math.PI / 2, height);
    if (right) wall(width, 0, Math.PI / 2, height);
    if (north) wall(0, 0, 0, width);
    if (south) wall(width, height, Math.PI, width);
}

const pools = new Map();

function paintPool(ice) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 240;
    const ctx = tile.getContext('2d');
    ctx.translate(120, 120);
    const water = ctx.createRadialGradient(0, 8, 12, 0, 0, 100);
    water.addColorStop(0, ice ? '#10213e' : '#111b15');
    water.addColorStop(0.76, ice ? '#286180' : '#365539');
    water.addColorStop(1, ice ? '#85c8de' : '#999344');
    ctx.fillStyle = water;
    ctx.strokeStyle = ice ? '#102432' : '#302419';
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
    for (let i = 0; i < 36; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 18);
        const depth = 52 + (i * 29) % 40;
        ctx.fillStyle = ice ? ['#4582a7', '#9cd9ec', '#629abf'][i % 3] : ['#554326', '#776634', '#aca64e'][i % 3];
        ctx.beginPath(); ctx.moveTo(-10, 96); ctx.lineTo(0, 104 + i % 7); ctx.lineTo(10, 97);
        ctx.lineTo(ice ? -7 : 2, ice ? depth : 87 + i % 8); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = ice ? '#caf6ff' : '#bece64'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-10, 96); ctx.lineTo(ice ? -7 : 2, ice ? depth : 87 + i % 8);
        if (ice) { ctx.lineTo(1, depth - 5); ctx.lineTo(-5, depth - 18); }
        ctx.stroke(); ctx.restore();
        if (!ice && i % 3 === 0) {
            const x = Math.cos(i) * depth * 0.77, y = Math.sin(i) * depth * 0.77;
            ctx.strokeStyle = '#a6d69299'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(x, y, 14, 4, 0, 0.2, 5.5); ctx.stroke();
            ctx.fillStyle = '#91a641';
            for (const lean of [-8, 2, 10]) {
                ctx.beginPath(); ctx.moveTo(x - 2, y); ctx.lineTo(x + lean, y - 26 + Math.abs(lean)); ctx.lineTo(x + 2, y); ctx.fill();
            }
        }
    }
    ctx.strokeStyle = ice ? '#dcfcff' : '#ffde75'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.stroke();
    for (const y of [-23, -10]) {
        ctx.beginPath(); ctx.moveTo(-17, y); ctx.lineTo(0, y + 9); ctx.lineTo(17, y); ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.font = 'bold 22px Georgia'; ctx.fillStyle = '#fff6ce';
    ctx.fillText('SLOW', 0, 26);
    return tile;
}

export function drawSlowTerrain(ctx, map, pool, contrast) {
    const ice = map.id === 'glacier';
    if (!pools.has(ice)) pools.set(ice, paintPool(ice));
    const r = pool.radius * 1.2;
    ctx.drawImage(pools.get(ice), pool.x - r, pool.y - r, r * 2, r * 2);
    if (contrast) {
        ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(pool.x, pool.y, pool.radius, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
}

const hazardTiles = new Map();

function paintHazardBed(kind, active) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 240;
    const ctx = tile.getContext('2d');
    ctx.translate(120, 120);
    const fire = kind === 'fire', storm = kind === 'storm';
    const light = fire ? '#ffcf68' : storm ? '#c8bcff' : '#ff78b7';
    const base = fire ? '#c54514' : storm ? '#633fa9' : '#921854';
    const bed = ctx.createRadialGradient(0, 0, 8, 0, 0, 101);
    bed.addColorStop(0, fire || storm ? (active ? light : base) : '#06020c');
    bed.addColorStop(0.74, active ? base : '#251a24'); bed.addColorStop(1, '#100d11');
    ctx.fillStyle = bed; ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0c090ddd'; ctx.lineWidth = 7; ctx.stroke();
    for (let i = 0; i < 24; i++) {
        const n = i * 17 % 23;
        ctx.save(); ctx.rotate(i * Math.PI / 12);
        ctx.fillStyle = fire ? '#392822' : storm ? '#423854' : '#351b35';
        ctx.strokeStyle = '#100c13'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-14, 94); ctx.lineTo(-7, 103 + n / 2);
        ctx.lineTo(12, 100 + n / 4); ctx.lineTo(10, 83 - n / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = light; ctx.globalAlpha = active ? 0.95 : 0.48;
        ctx.beginPath(); ctx.moveTo(-13, 94); ctx.lineTo(10, 83 - n / 2); ctx.stroke();
        ctx.globalAlpha = 1;
        if (fire) {
            // Stagger concentric rows of broken basalt so the molten seams branch.
            ctx.rotate((i % 3) * 0.012);
            ctx.fillStyle = active ? '#66271a' : '#322625'; ctx.strokeStyle = active ? light : '#a94323';
            ctx.lineWidth = active ? 2 : 1;
            ctx.beginPath(); ctx.moveTo(-10, 87); ctx.lineTo(-4, 52 + n); ctx.lineTo(5, 35 + n);
            ctx.lineTo(11, 82); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.rotate(0.12); ctx.fillStyle = active ? '#973319' : '#48261d';
            ctx.beginPath(); ctx.moveTo(-5, 44); ctx.lineTo(0, 7 + n); ctx.lineTo(5, 39 + n / 2); ctx.fill();
        } else if (storm) {
            ctx.strokeStyle = active ? light : '#ab875a'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(-9, 76); ctx.lineTo(9, 76); ctx.lineTo(6, 53); ctx.lineTo(-6, 53); ctx.closePath(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-4, 69); ctx.lineTo(3, 64); ctx.lineTo(-3, 61); ctx.lineTo(n % 6, 56); ctx.stroke();
            if (i === 0 || i === 4) {
                ctx.beginPath(); ctx.moveTo(0, -45); ctx.lineTo(39, 22); ctx.lineTo(-39, 22); ctx.closePath(); ctx.stroke();
            }
        } else {
            ctx.fillStyle = active ? '#b12970' : '#572244'; ctx.strokeStyle = light; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(-11, 84); ctx.lineTo(9, 76); ctx.lineTo(22, 32 + n); ctx.closePath(); ctx.fill();
            ctx.beginPath(); ctx.moveTo(-11, 84); ctx.lineTo(22, 32 + n); ctx.stroke();
            if (i % 4 === 0) {
                ctx.beginPath(); ctx.moveTo(0, 66); ctx.bezierCurveTo(78, 8, 10, -38, -15, -13); ctx.stroke();
            }
        }
        ctx.restore();
    }
    return tile;
}

export function drawHazardTerrain(ctx, map, pool, phase, time, contrast) {
    const { x, y, radius: r } = pool;
    const active = phase >= 4, warning = phase >= 2 && !active;
    const key = `${map.hazard}:${active}`;
    if (!hazardTiles.has(key)) hazardTiles.set(key, paintHazardBed(map.hazard, active));
    ctx.save(); ctx.translate(x, y);
    ctx.save(); ctx.rotate(pool.x % 6);
    ctx.drawImage(hazardTiles.get(key), -1.2 * r, -1.2 * r, 2.4 * r, 2.4 * r); ctx.restore();
    if (active || warning || contrast) {
        ctx.strokeStyle = contrast ? '#fff' : active ? '#fff6ca' : '#ffcd62';
        ctx.lineWidth = active ? 4 : 2;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    }
    if (warning) {
        ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r - 5, -Math.PI / 2, Math.PI * (phase - 2.5)); ctx.stroke();
        ctx.textAlign = 'center'; ctx.font = 'bold 14px system-ui'; ctx.fillStyle = '#fff2b5';
        ctx.lineWidth = 5; ctx.strokeStyle = '#190e14';
        ctx.strokeText('DANGER SOON', 0, 5, 1.75 * r); ctx.fillText('DANGER SOON', 0, 5, 1.75 * r);
    } else if (active) {
        ctx.fillStyle = '#fff4ad'; ctx.strokeStyle = '#f6ebff'; ctx.lineWidth = 2.5;
        for (let i = 0; i < 7; i++) {
            const angle = i * 2.4, h = r * (0.22 + 0.08 * Math.sin(time * 9 + i));
            const d = r * (0.27 + i * 0.065);
            const px = Math.cos(angle) * d, py = Math.sin(angle) * d;
            ctx.beginPath();
            if (map.hazard === 'fire') {
                ctx.moveTo(px, py);
                ctx.quadraticCurveTo(px - 13, py - 6, px + 3, py - h);
                ctx.quadraticCurveTo(px + 11, py - 3, px, py); ctx.fill();
            } else if (map.hazard === 'storm') {
                ctx.moveTo(px, py);
                ctx.lineTo(px / 2 - h / 3, py / 2); ctx.lineTo(px / 2 + 5, py / 2 - 6); ctx.lineTo(0, 0); ctx.stroke();
            } else {
                ctx.arc(0, 0, d, angle + time * 2, angle + time * 2 + 1.3); ctx.stroke();
            }
        }
    }
    ctx.restore();
}

const debris = {
    hollow: ['#716657', '#b6a080', 1.5],
    marsh: ['#586548', '#a4ab65', 2.4],
    citadel: ['#67413a', '#c37950', 1.2],
    glacier: ['#507489', '#badfe3', 2.2],
    archive: ['#796350', '#d3b983', 1.4],
    rift: ['#584261', '#a683b5', 1.8]
};

export function paintFloorDebris(ctx, map, width, height) {
    const [stone, light, aspect] = debris[map.id] ?? debris.hollow;
    // Independent seed keeps the scatter fixed when the tiled ground finishes loading.
    let seed = 97;
    for (const c of map.id) seed = (seed * 31 + c.charCodeAt(0)) % 2147483647;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const cols = Math.max(1, Math.floor(width / 115)), rows = Math.max(1, Math.floor(height / 108));
    for (let i = 0; i < cols * rows; i++) {
        const x = 60 + (i % cols + random()) * (width - 120) / cols;
        const y = 60 + (Math.floor(i / cols) + random()) * (height - 120) / rows;
        if (Math.hypot(x - width / 2, y - height / 2) < 82) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(random() * Math.PI);
        ctx.globalAlpha = 0.42 + random() * 0.28;
        const count = 2 + Math.floor(random() * 4);
        for (let j = 0; j < count; j++) {
            const size = (3 + random() * 3) / (1 + j * 0.46);
            ctx.save(); ctx.translate(j * 6, (random() - 0.5) * 13); ctx.rotate(random() * 1.4);
            ctx.scale(size * (j ? 1.3 : aspect), size);
            ctx.fillStyle = '#060a10aa'; ctx.beginPath(); ctx.ellipse(0.1, 0.4, 1.1, 0.78, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = stone; ctx.beginPath(); ctx.moveTo(-1, 0); ctx.lineTo(-0.45, -0.74);
            ctx.lineTo(0.35, -0.85); ctx.lineTo(1, 0); ctx.lineTo(0.43, 0.73); ctx.lineTo(-0.6, 0.6); ctx.fill();
            ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(-1, 0); ctx.lineTo(-0.45, -0.74);
            ctx.lineTo(0.35, -0.85); ctx.lineTo(0.56, -0.4); ctx.lineTo(-0.32, -0.18); ctx.fill();
            ctx.restore();
        }
        if (i % 3 === 0) {
            ctx.strokeStyle = light; ctx.lineWidth = 1; ctx.globalAlpha = 0.36;
            ctx.beginPath();
            if (map.id === 'marsh') {
                ctx.moveTo(-3, 0); ctx.quadraticCurveTo(-18, -12, -23, -4); ctx.quadraticCurveTo(-15, 3, -3, 0);
                ctx.moveTo(-3, 0); ctx.lineTo(-18, -4);
            } else if (map.id === 'archive') {
                ctx.moveTo(-6, 0); ctx.lineTo(-16, -7); ctx.lineTo(-23, 4); ctx.lineTo(-11, 6); ctx.closePath();
                ctx.fillStyle = light; ctx.fill(); ctx.strokeStyle = '#2a1e20'; ctx.moveTo(-15, -3); ctx.lineTo(-10, 0); ctx.moveTo(-17, 0); ctx.lineTo(-12, 3);
            } else {
                ctx.moveTo(-4, 0); ctx.lineTo(-15, -4); ctx.lineTo(-21, 0); ctx.lineTo(-34, -2);
                ctx.moveTo(-15, -4); ctx.lineTo(-17, -10);
            }
            ctx.stroke();
        }
        ctx.restore();
    }
}

function blotches(ctx, random, width, height, tint, count, size, spread) {
    for (let i = 0; i < count; i++) {
        const x = random() * width, y = random() * height, r = size * (0.5 + random());
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
        gradient.addColorStop(0, shift(tint, (random() - 0.5) * spread * 2));
        gradient.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = gradient;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
}

function organicBlob(ctx, random, x, y, rx, ry, fill, stroke = null) {
    const points = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
        const angle = i / count * Math.PI * 2;
        const wobble = 0.72 + random() * 0.48;
        points.push({ x: x + Math.cos(angle) * rx * wobble, y: y + Math.sin(angle) * ry * wobble });
    }
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
        const current = points[i], next = points[(i + 1) % count];
        const midX = (current.x + next.x) / 2, midY = (current.y + next.y) / 2;
        if (i === 0) ctx.moveTo(midX, midY);
        ctx.quadraticCurveTo(current.x, current.y, midX, midY);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
}

// Ashen Hollow: scorched earth, wind-smoothed ash and scattered broken stone.
function hollow(ctx, random, width, height, tint) {
    blotches(ctx, random, width, height, tint, 60, 90, 10);
    for (let i = 0; i < 14; i++) {
        const x = random() * width, y = random() * height;
        organicBlob(ctx, random, x, y, 24 + random() * 24, 18 + random() * 17, shift(tint, 5 + random() * 6), "#0b131746");
    }
    ctx.fillStyle = "#c9c2b012";
    for (let i = 0; i < 400; i++) ctx.fillRect(random() * width, random() * height, 2, 2);
}

// Drowned Wilds: dark mud with shallow water pools and moss.
function marsh(ctx, random, width, height, tint) {
    blotches(ctx, random, width, height, tint, 70, 100, 12);
    for (let i = 0; i < 9; i++) {
        const x = random() * width, y = random() * height, rx = 60 + random() * 90, ry = 25 + random() * 35;
        ctx.fillStyle = "#0e2a3088"; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, random() * 0.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#7fb4b02a"; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.strokeStyle = "#a9d8d018"; ctx.beginPath(); ctx.ellipse(x - rx * 0.2, y - ry * 0.2, rx * 0.4, ry * 0.25, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = "#5f8a4a26";
    for (let i = 0; i < 260; i++) { ctx.beginPath(); ctx.arc(random() * width, random() * height, 1 + random() * 3, 0, Math.PI * 2); ctx.fill(); }
}

// Cinder Citadel: soot-dark stone with low, branching ember seams instead of a tile grid.
function citadel(ctx, random, width, height, tint) {
    blotches(ctx, random, width, height, tint, 55, 105, 9);
    for (let i = 0; i < 22; i++) organicBlob(ctx, random, random() * width, random() * height,
        25 + random() * 42, 16 + random() * 28, "#090d12" + (i % 2 ? "22" : "30"));
    ctx.lineCap = "round";
    for (let i = 0; i < 10; i++) {
        let x = random() * width, y = random() * height;
        ctx.strokeStyle = "#ff7a2c44"; ctx.lineWidth = 2 + random(); ctx.shadowColor = "#ff6a1a"; ctx.shadowBlur = 7;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
            const cx = x + (random() - 0.5) * 55, cy = y + (random() - 0.5) * 50;
            x += (random() - 0.5) * 62; y += (random() - 0.5) * 56;
            ctx.quadraticCurveTo(cx, cy, x, y);
        }
        ctx.stroke();
    }
    ctx.shadowBlur = 0;
}

// Glass Expanse: smooth ice sheet with softly meandering fractures and frost glints.
function glacier(ctx, random, width, height, tint) {
    const sheen = ctx.createLinearGradient(0, 0, width, height);
    sheen.addColorStop(0, shift(tint, 14)); sheen.addColorStop(0.5, shift(tint, -4)); sheen.addColorStop(1, shift(tint, 10));
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, width, height);
    blotches(ctx, random, width, height, tint, 30, 140, 14);
    ctx.strokeStyle = "#d8f4ff30"; ctx.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
        let x = random() * width, y = random() * height;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
            const cx = x + (random() - 0.5) * 90, cy = y + (random() - 0.5) * 70;
            x += (random() - 0.5) * 140; y += (random() - 0.5) * 90;
            ctx.quadraticCurveTo(cx, cy, x, y);
        }
        ctx.stroke();
    }
    ctx.fillStyle = "#ffffff30";
    for (let i = 0; i < 120; i++) ctx.fillRect(random() * width, random() * height, 1.5, 1.5);
}

// Storm Archive: rain-dark slate, scattered ink-like marks and worn traces of old script.
function archive(ctx, random, width, height, tint) {
    blotches(ctx, random, width, height, tint, 48, 115, 10);
    for (let i = 0; i < 28; i++) {
        const x = random() * width, y = random() * height, w = 10 + random() * 20;
        ctx.save(); ctx.translate(x, y); ctx.rotate((random() - 0.5) * 1.2);
        ctx.strokeStyle = "#c8b8ff" + (i % 2 ? "20" : "28"); ctx.lineWidth = 1 + random(); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-w, 0); ctx.quadraticCurveTo(-w * 0.2, -5 - random() * 5, w * 0.3, 0);
        ctx.quadraticCurveTo(w * 0.7, 4 + random() * 4, w, -2); ctx.stroke();
        if (random() < 0.45) { ctx.beginPath(); ctx.moveTo(-w * 0.15, 2); ctx.quadraticCurveTo(w * 0.1, 8, w * 0.36, 3); ctx.stroke(); }
        ctx.restore();
    }
}

// Starless Gate: void ground with drifting stardust and soft, broken nebula-like islands.
function rift(ctx, random, width, height, tint) {
    ctx.fillStyle = shift(tint, -10); ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 220; i++) { ctx.fillStyle = `rgba(220,200,255,${0.08 + random() * 0.22})`; ctx.beginPath(); ctx.arc(random() * width, random() * height, 0.6 + random() * 1.2, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < 24; i++) {
        const x = random() * width, y = random() * height, size = 36 + random() * 52;
        organicBlob(ctx, random, x, y, size, size * (0.4 + random() * 0.45), shift(tint, 4 + random() * 8), "#b07cff30");
    }
}

const PAINTERS = { hollow, marsh, citadel, glacier, archive, rift };

export function paintGround(ctx, map, random, width, height) {
    (PAINTERS[map.id] ?? hollow)(ctx, random, width, height, map.tint);
}
