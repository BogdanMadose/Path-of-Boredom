// Ability-specific canvas art. All geometry is transient; no combat timers or saved fields live here.
import { drawWavefront, strokeEdge } from './arpg-combat-art.js';
const TAU = Math.PI * 2;
function line(ctx, points) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    strokeEdge(ctx);
}
function polygon(ctx, points, fill = true) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    if (fill) ctx.fill();
    strokeEdge(ctx);
}
function ring(ctx, x, y, radius) { ctx.beginPath(); ctx.arc(x, y, Math.max(1, radius), 0, TAU); strokeEdge(ctx); }
function leaf(ctx, x, y, size, angle) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(-size, 0); ctx.quadraticCurveTo(0, -size, size, 0); ctx.quadraticCurveTo(0, size, -size, 0); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-size * 0.7, 0); ctx.lineTo(size, 0); ctx.strokeStyle = '#fff7cb'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
}
function arrow(ctx, length, width = 3) {
    ctx.lineWidth = width;
    line(ctx, [[0, 0], [length, 0]]);
    polygon(ctx, [[length, 0], [length - 15, -6], [length - 11, 0], [length - 15, 6]]);
    ctx.save(); ctx.fillStyle = '#fff7ce';
    ctx.beginPath(); ctx.moveTo(length, 0); ctx.lineTo(length - 15, -6); ctx.lineTo(length - 11, 0); ctx.fill(); ctx.restore();
}
function halo(ctx, radius, count, phase, stones = false) {
    for (let i = 0; i < count; i++) {
        const angle = i * TAU / count + phase, x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
        if (stones) polygon(ctx, [[x - 6, y - 4], [x + 4, y - 7], [x + 8, y + 2], [x - 2, y + 7]]);
        else leaf(ctx, x, y, 7, angle);
    }
}
// SVG paths in a 100-unit radius. Clip the artwork to the live cone rather than stretching a bitmap.
let executionArt;
function drawExecutionArc(ctx, radius, arc, progress, reduced, trim) {
    const t = reduced ? 1 : Math.min(1, progress / 0.62);
    const sweep = 1 - (1 - t) ** 2;
    const head = -arc + 2 * arc * sweep;
    ctx.scale(radius / 100, radius / 100);
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#ffc478a0';
    ctx.beginPath(); ctx.arc(0, 0, 99, -arc, arc); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 100, -arc, head); ctx.closePath(); ctx.clip();
    if (typeof Path2D === 'function') {
        executionArt ??= {
            crescent: new Path2D('M-100 0A100 100 0 1 1 100 0A100 100 0 1 1-100 0Z M-100 0C-59-108 74-91 78 0C74 91-59 108-100 0Z'),
            edge: new Path2D('M-100 0A100 100 0 1 1 100 0A100 100 0 1 1-100 0Z M-100 0C-74-126 94-125 96 0C94 125-74 126-100 0Z'),
            spark: new Path2D('M0-6L1.4-1.4 4 0 1.4 1.4 0 6-1.4 1.4-4 0-1.4-1.4Z')
        };
        ctx.fillStyle = '#d73c17ba'; ctx.fill(executionArt.crescent, 'evenodd');
        ctx.fillStyle = trim || '#ffb446'; ctx.fill(executionArt.edge, 'evenodd');
    }
    ctx.strokeStyle = '#fff6cc'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(0, 0, 98.8, -arc, head); ctx.stroke();
    ctx.strokeStyle = '#ff8d39'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, 0, 89, -arc, head); strokeEdge(ctx);
    for (let i = 1; i < 12; i++) {
        const a = arc * (i / 6 - 1);
        if (a > head) break;
        ctx.save(); ctx.rotate(a);
        const x = 78 - (i % 3) * 6;
        ctx.fillStyle = trim || '#ffad49'; ctx.beginPath(); ctx.moveTo(x, 0);
        ctx.quadraticCurveTo(x + 7, -3, 87, -13); ctx.lineTo(x + 5, 0); ctx.fill();
        if (executionArt && i % 3 === 0) {
            ctx.translate(89, 0); ctx.fillStyle = '#fff6cf'; ctx.fill(executionArt.spark);
        }
        ctx.restore();
    }
    if (!reduced && t < 1) {
        ctx.rotate(head);
        ctx.fillStyle = '#fff4bd'; ctx.beginPath(); ctx.moveTo(32, 0);
        ctx.lineTo(95, -7); ctx.lineTo(100, 0); ctx.fill();
        ctx.fillStyle = '#ffac48'; ctx.beginPath(); ctx.moveTo(53, -2);
        ctx.quadraticCurveTo(85, -12, 87, -37); ctx.lineTo(95, -7); ctx.fill();
    }
}

const signatures = {
    knight: { guard: 'shield', chain: 'lightning', frost: 'cross', meteor: 'lance', burst: 'fang', nova: 'fire', siphon: 'splash', nullwave: 'gale' },
    ranger: { guard: 'shield', chain: 'arrow', frost: 'leaf', meteor: 'volley', burst: 'fang', nova: 'rune', siphon: 'cross', nullwave: 'gale', reap: 'lance' },
    sorcerer: { guard: 'shield', chain: 'lightning', frost: 'ice', meteor: 'fire', burst: 'lance', nova: 'rune', siphon: 'splash', nullwave: 'gale', reap: 'void', attack: 'rune' },
    warden: { guard: 'shield', chain: 'void', frost: 'ice', meteor: 'quake', burst: 'fang', nova: 'rune', siphon: 'cross', nullwave: 'gale', reap: 'lightning' }
};

export function drawClassSkillEffect(ctx, item, progress, reduced = false, trim = '') {
    if (reduced) progress = 0.65;
    const r = Math.max(1, item.radius), bloom = 0.7 + progress * 0.3;
    const phase = reduced ? 0 : progress * 1.5;
    ctx.save(); ctx.translate(item.x, item.y);
    const { heroClass: hero, skill } = item;
    const ranged = hero === 'ranger' && (item.variant === 'link' || ['chain', 'reap', 'meteor', 'siphon', 'nova', 'burst'].includes(skill));
    const magic = hero === 'sorcerer' && ['attack', 'burst', 'chain'].includes(skill);
    const heading = item.angle ?? 0;
    if (ranged || magic) {
        const height = magic ? 43 : 36;
        const drop = Math.min(height - 19, r * 0.2);
        const dx = Math.cos(heading) * r, dy = Math.sin(heading) * r;
        ctx.save(); ctx.strokeStyle = '#06091666'; ctx.lineWidth = skill === 'burst' ? 9 : 4;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(dx, dy); ctx.stroke(); ctx.restore();
        ctx.translate(0, -height);
        ctx.rotate(Math.atan2(dy + drop, dx)); ctx.scale(Math.hypot(dx, dy + drop) / r, 1);
    } else ctx.rotate(heading);
    ctx.strokeStyle = item.color; ctx.fillStyle = trim || item.color; ctx.lineWidth = 3.5;
    ctx.lineJoin = 'miter'; ctx.miterLimit = 2; ctx.lineCap = 'butt';
    const style = signatures[hero]?.[skill];
    if (style) {
        const lane = skill === 'attack' || item.variant === 'link' || (skill === 'chain' && hero !== 'warden') ||
            (hero === 'knight' && ['frost', 'meteor', 'burst'].includes(skill)) || (hero === 'sorcerer' && skill === 'burst') ||
            (hero === 'ranger' && ['meteor', 'siphon', 'reap'].includes(skill));
        const fan = hero === 'ranger' && (skill === 'nova' || skill === 'burst');
        const reach = fan ? r * (skill === 'nova' ? 0.25 : 0.4) : r;
        const arc = fan ? 0.36 : hero === 'knight' && skill === 'nullwave' ? item.arc ?? Math.PI / 3 :
            hero === 'warden' && (skill === 'burst' || skill === 'frost') ? item.arc ?? 0.8 : Math.PI;
        const width = lane ? item.width ?? (skill === 'burst' ? 40 : 22) : 0;
        drawWavefront(ctx, style, trim || item.color, hero === 'warden' || hero === 'sorcerer' ? '#f0fcff' : '#fff9df',
            reach, reduced ? 1 : progress, arc, skill === 'nullwave' && hero === 'warden' ? item.inner ?? r * 0.4 : 0, width);
        if (lane && skill !== 'attack' && !reduced && progress < 0.5 && typeof Path2D === 'function') {
            ctx.beginPath(); ctx.rect(-32, -r - 48, 32 + r * (1 - (1 - progress * 2) ** 2), r * 2 + 96); ctx.clip();
        }
    }
    if (hero === 'sorcerer') {
        if (skill === 'attack') {
            const head = r * Math.min(1, progress * 2.5);
            ctx.lineWidth = 6; ctx.strokeStyle = '#201635';
            line(ctx, [[Math.max(0, head - 42), 0], [head, 0]]);
            ctx.strokeStyle = trim || '#bd90ff'; ctx.lineWidth = 4;
            line(ctx, [[Math.max(0, head - 40), 0], [head, 0]]);
            ctx.strokeStyle = '#fff6ff'; ctx.lineWidth = 1.5;
            line(ctx, [[Math.max(0, head - 32), 0], [head, 0]]);
            polygon(ctx, [[head + 8, 0], [head, -6], [head - 10, 0], [head, 6]]);
            ctx.fillStyle = '#ddfaff'; polygon(ctx, [[head + 6, 0], [head, -4], [head - 7, 0]]);
            ring(ctx, head, 0, 2);
            ctx.restore();
            return;
        }
        const pale = '#f3ecff';
        const baseAlpha = ctx.globalAlpha;
        const glow = alpha => { ctx.globalAlpha = baseAlpha * Math.max(0, Math.min(1, alpha)); };
        const fade = 1 - progress;
        if (skill === 'burst') {
            // Comet lance: a tapered beam with a bright comet head racing to the end.
            const w = (item.width ?? 40) / 2, head = r * Math.min(1, progress * 2);
            glow(0.35 * fade + 0.15); polygon(ctx, [[0, -w * 0.4], [r, -w], [r, w], [0, w * 0.4]]);
            glow(1); ctx.strokeStyle = pale; ctx.lineWidth = 3; line(ctx, [[0, 0], [head, 0]]);
            ctx.fillStyle = pale; ctx.beginPath(); ctx.arc(head, 0, 7 + 5 * fade, 0, TAU); ctx.fill();
            for (let i = 1; i <= 5; i++) ring(ctx, head - i * 14, Math.sin(i * 2 + phase * 6) * 6, 2);
        } else if (skill === 'guard') {
            // Astral veil: rotating hexagram shell around the sorcerer.
            const shell = r * (0.75 + 0.25 * bloom);
            for (const offset of [0, Math.PI / 6]) {
                polygon(ctx, Array.from({ length: 3 }, (_, i) => {
                    const a = i * TAU / 3 + offset + phase; return [Math.cos(a) * shell, Math.sin(a) * shell];
                }), false);
            }
            glow(0.25 * fade + 0.1); ctx.beginPath(); ctx.arc(0, 0, shell, 0, TAU); ctx.fill();
            glow(1); ring(ctx, 0, 0, shell);
        } else if (skill === 'nova') {
            // Arcane nova: expanding rune circle with orbiting glyph dots.
            ring(ctx, 0, 0, r * bloom); ring(ctx, 0, 0, r * bloom * 0.7);
            for (let i = 0; i < 8; i++) {
                const a = i * TAU / 8 - phase * 2, x = Math.cos(a) * r * bloom * 0.85, y = Math.sin(a) * r * bloom * 0.85;
                polygon(ctx, [[x, y - 6], [x + 5, y], [x, y + 6], [x - 5, y]]);
            }
        } else if (skill === 'chain') {
            // Arc relay: jagged lightning bolt from the caster/previous target.
            ctx.lineWidth = 3;
            const points = [[0, 0]];
            for (let i = 1; i < 6; i++) points.push([r * i / 6, (Math.sin(i * 12.9 + progress * 40) * 0.5) * 22]);
            points.push([r, 0]);
            line(ctx, points); ctx.strokeStyle = pale; ctx.lineWidth = 1; line(ctx, points);
            ring(ctx, 0, 0, 10 * fade + 4);
        } else if (skill === 'frost') {
            // Rime sphere: snowflake burst with icy spokes.
            ctx.strokeStyle = '#d8f4ff';
            for (let i = 0; i < 6; i++) {
                const a = i * TAU / 6 + phase * 0.3, cx = Math.cos(a), cy = Math.sin(a), rr = r * bloom;
                line(ctx, [[0, 0], [cx * rr, cy * rr]]);
                for (const t of [0.45, 0.7]) {
                    const bx = cx * rr * t, by = cy * rr * t, s = rr * 0.15;
                    line(ctx, [[bx + Math.cos(a + 0.8) * s, by + Math.sin(a + 0.8) * s], [bx, by], [bx + Math.cos(a - 0.8) * s, by + Math.sin(a - 0.8) * s]]);
                }
            }
            glow(0.2 * fade); ctx.fillStyle = item.color; ctx.beginPath(); ctx.arc(0, 0, r * bloom, 0, TAU); ctx.fill();
        } else if (skill === 'reap') {
            // Soul needle: a thin piercing spike dropping onto the target.
            const drop = r * 2 * (1 - Math.min(1, progress * 3));
            ctx.lineWidth = 2; polygon(ctx, [[-3, -drop - 30], [0, -drop], [3, -drop - 30]]);
            ctx.strokeStyle = pale; line(ctx, [[0, -drop - 40], [0, -drop]]);
            if (progress > 0.3) { ring(ctx, 0, 0, r * (progress - 0.3) * 1.6); ring(ctx, 0, 0, 4); }
        } else if (skill === 'meteor') {
            // Falling star: star streaks down, then a starburst crater.
            const impact = Math.min(1, progress * 2.5);
            if (impact < 1) {
                const sy = -r * 2.5 * (1 - impact), sx = -r * 1.2 * (1 - impact);
                ctx.lineWidth = 4; line(ctx, [[sx - 40, sy - 70], [sx, sy]]);
                ctx.fillStyle = pale; ctx.beginPath(); ctx.arc(sx, sy, 9, 0, TAU); ctx.fill();
            } else {
                const rr = r * bloom;
                polygon(ctx, Array.from({ length: 10 }, (_, i) => {
                    const a = i * TAU / 10 - Math.PI / 2, k = i % 2 ? 0.45 : 1; return [Math.cos(a) * rr * k, Math.sin(a) * rr * k];
                }), false);
                glow(0.3 * fade); ctx.beginPath(); ctx.arc(0, 0, rr * 0.6, 0, TAU); ctx.fill();
            }
        } else if (skill === 'siphon') {
            // Astral draught: motes spiral inward from the target.
            ctx.fillStyle = '#c9fff2';
            for (let i = 0; i < 7; i++) {
                const a = i * TAU / 7 + phase * 4, d = r * (1 - progress) * (0.6 + (i % 3) * 0.2);
                ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 3.5, 0, TAU); ctx.fill();
            }
            ring(ctx, 0, 0, r * 0.4 * fade + 3);
        } else {
            // Spellbreak: shattering shock ring with broken shards flying outward.
            ctx.lineWidth = 4 * fade + 1; ring(ctx, 0, 0, r * bloom);
            for (let i = 0; i < 10; i++) {
                const a = i * TAU / 10, d = r * bloom * (0.85 + progress * 0.3);
                polygon(ctx, [[Math.cos(a) * d, Math.sin(a) * d], [Math.cos(a + 0.12) * (d + 10), Math.sin(a + 0.12) * (d + 10)], [Math.cos(a - 0.05) * (d + 14), Math.sin(a - 0.05) * (d + 14)]]);
            }
        }
    } else if (hero === 'knight') {
        if (skill === 'chain') {
            const points = [[0, 0]];
            for (let i = 1; i <= 8; i++) points.push([r * i / 8, i === 8 ? 0 : Math.sin(i * 2.4 + phase) * 12]);
            ctx.lineWidth = 6; line(ctx, points);
            ctx.strokeStyle = '#fff1ae'; ctx.lineWidth = 2; line(ctx, points);
            for (let i = 1; i < 5; i++) polygon(ctx, [[r * i / 5 - 4, 3], [r * i / 5, -12], [r * i / 5 + 6, 4]]);
        } else if (skill === 'frost') {
            const w = (item.width ?? 48) / 2;
            ctx.globalAlpha *= 0.55;
            polygon(ctx, [[0, -w], [r, -w * 0.7], [r, w * 0.7], [0, w]]);
            for (let i = 1; i <= 7; i++) {
                const x = r * i / 8;
                polygon(ctx, [[x - 9, -w], [x, -w - 12 * bloom], [x + 9, -w]]);
                polygon(ctx, [[x - 9, w], [x, w + 12 * bloom], [x + 9, w]]);
            }
            ctx.strokeStyle = '#fff0bf'; line(ctx, [[0, 0], [r, 0]]);
        } else if (skill === 'reap') {
            drawExecutionArc(ctx, r, item.arc ?? 80 * Math.PI / 180, progress, reduced, trim);
        } else if (skill === 'meteor' || skill === 'burst') {
            const w = (item.width ?? 44) / 2;
            polygon(ctx, [[0, -w], [r * 0.8, -w * 0.65], [r, 0], [r * 0.8, w * 0.65], [0, w]]);
            ctx.strokeStyle = '#fff7c5'; ctx.lineWidth = 4; line(ctx, [[0, 0], [r, 0]]);
            if (skill === 'meteor') {
                ring(ctx, r, 0, 16 + progress * 10);
                for (let i = 0; i < 8; i++) { const a = i * TAU / 8; line(ctx, [[r + Math.cos(a) * 20, Math.sin(a) * 20], [r + Math.cos(a) * 30, Math.sin(a) * 30]]); }
            } else for (let i = 0; i < 6; i++) polygon(ctx, [[r * i / 6, -w], [r * i / 6 + 12, -w - 15], [r * i / 6 + 22, -w]]);
        } else if (skill === 'siphon') {
            ring(ctx, 0, 0, r * bloom); ring(ctx, 0, 0, r * 0.65);
            polygon(ctx, [[0, -r * 0.7], [r * 0.35, 0], [0, r * 0.6], [-r * 0.35, 0]]);
            for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; line(ctx, [[Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3]]); }
        } else if (skill === 'nullwave') {
            const arc = item.arc ?? Math.PI / 3;
            for (let i = 0; i < 9; i++) {
                const a = -arc + i * arc / 4;
                polygon(ctx, [[Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4], [Math.cos(a - 0.05) * r * bloom, Math.sin(a - 0.05) * r * bloom], [Math.cos(a + 0.05) * r * bloom, Math.sin(a + 0.05) * r * bloom]]);
            }
            ctx.beginPath(); ctx.arc(0, 0, r * bloom, -arc, arc); strokeEdge(ctx);
        } else if (skill === 'nova') {
            ring(ctx, 0, 0, r * bloom);
            for (let i = 0; i < 12; i++) {
                const a = i * TAU / 12, x = Math.cos(a) * r * bloom, y = Math.sin(a) * r * bloom;
                polygon(ctx, [[x - 6, y + 6], [x, y - 18], [x + 6, y + 6]]);
            }
        } else if (skill === 'guard') {
            polygon(ctx, Array.from({ length: 6 }, (_, i) => [Math.cos(i * TAU / 6) * r * 0.55, Math.sin(i * TAU / 6) * r * 0.55]), false);
            for (let i = 0; i < 8; i++) { const a = i * TAU / 8; polygon(ctx, [[Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7], [Math.cos(a + 0.1) * r, Math.sin(a + 0.1) * r], [Math.cos(a + 0.2) * r * 0.7, Math.sin(a + 0.2) * r * 0.7]]); }
        }
    } else if (hero === 'ranger') {
        if (skill === 'chain') {
            ctx.lineWidth = 3; arrow(ctx, r);
            for (let i = 1; i < 4; i++) line(ctx, [[r * i / 4 - 8, -6], [r * i / 4, 0], [r * i / 4 - 8, 6]]);
            ring(ctx, r, 0, 10 + progress * 10);
        } else if (skill === 'frost') {
            if (item.variant === 'link') arrow(ctx, r);
            else {
                ring(ctx, 0, 0, r * bloom);
                for (let i = 0; i < 8; i++) {
                    const a = i * TAU / 8;
                    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(a + 0.5) * r * 0.6, Math.sin(a + 0.5) * r * 0.6, Math.cos(a) * r * bloom, Math.sin(a) * r * bloom); strokeEdge(ctx);
                    leaf(ctx, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, 10, a);
                }
            }
        } else if (skill === 'reap') {
            ctx.lineWidth = 1.5; arrow(ctx, r);
            for (const radius of [14, 23]) ring(ctx, r, 0, radius);
            line(ctx, [[r - 32, 0], [r + 32, 0]]); line(ctx, [[r, -32], [r, 32]]);
            for (let i = 1; i < 8; i++) ring(ctx, r * i / 8, 0, 1.5);
        } else if (skill === 'meteor') {
            arrow(ctx, r * (0.8 + progress * 0.2), item.width ?? 5);
            for (const y of [-7, 7]) line(ctx, [[r * 0.15, y], [r * 0.15 + 18, 0], [r * 0.15 + 26, y]]);
        } else if (skill === 'siphon') {
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(r * 0.3, 18, r * 0.7, -18, r, 0); strokeEdge(ctx);
            for (let i = 0; i < 5; i++) leaf(ctx, r * ((i / 5 + progress * 0.25) % 1), Math.sin(i + phase) * 9, 7, -0.5 + phase);
            polygon(ctx, [[r - 4, -12], [r + 4, -12], [r + 4, -4], [r + 12, -4], [r + 12, 4], [r + 4, 4], [r + 4, 12], [r - 4, 12], [r - 4, 4], [r - 12, 4], [r - 12, -4], [r - 4, -4]]);
        } else if (skill === 'nullwave') {
            for (let i = 0; i < 4; i++) {
                const a = i * Math.PI / 2 + phase;
                ctx.beginPath(); ctx.arc(0, 0, r * bloom * (0.6 + i * 0.1), a, a + 1.1); strokeEdge(ctx);
                leaf(ctx, Math.cos(a + 1.1) * r * bloom, Math.sin(a + 1.1) * r * bloom, 9, a + 1.1);
            }
        } else if (skill === 'nova' || skill === 'burst') {
            const count = skill === 'nova' ? 5 : item.count ?? 7;
            for (let i = 0; i < count; i++) {
                ctx.save(); ctx.rotate(-0.36 + i * 0.72 / (count - 1));
                arrow(ctx, r * (skill === 'nova' ? 0.25 : 0.4), skill === 'nova' ? 2 : 3);
                if (skill === 'burst') line(ctx, [[r * 0.1, -8], [r * 0.1 + 16, 0], [r * 0.1, 8]]);
                ctx.restore();
            }
        } else if (skill === 'guard') {
            ring(ctx, 0, 0, r * 0.65);
            halo(ctx, r * 0.65, 10, phase);
            for (let i = 0; i < 6; i++) { const a = i * TAU / 6; line(ctx, [[Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5], [Math.cos(a + 0.07) * r * 0.85, Math.sin(a + 0.07) * r * 0.85]]); }
        }
    } else if (hero === 'warden') {
        if (skill === 'chain') {
            for (let arm = 0; arm < 3; arm++) {
                ctx.beginPath();
                for (let i = 0; i <= 24; i++) {
                    const a = arm * TAU / 3 + i / 24 * TAU + phase, radius = r * (1 - i / 28) * bloom;
                    const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
                    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
                }
                ctx.stroke();
            }
            halo(ctx, r * (1 - progress * 0.65), 7, -phase, true);
        } else if (skill === 'frost' || skill === 'burst') {
            const arc = item.arc ?? 0.8;
            for (let i = 0; i < 9; i++) {
                const a = -arc + i * arc / 4;
                const radius = r * bloom, inner = radius * (skill === 'frost' ? 0.6 : 0.35);
                polygon(ctx, [[Math.cos(a - 0.07) * inner, Math.sin(a - 0.07) * inner], [Math.cos(a) * radius, Math.sin(a) * radius], [Math.cos(a + 0.07) * inner, Math.sin(a + 0.07) * inner]]);
            }
            if (skill === 'frost') { ctx.strokeStyle = '#effcff'; ctx.beginPath(); ctx.arc(0, 0, r * bloom * 0.7, -arc, arc); ctx.stroke(); }
            else halo(ctx, r * 0.3, 5, 0, true);
        } else if (skill === 'reap') {
            polygon(ctx, [[-r * 0.7, -r], [r * 0.7, -r], [r * 0.8, 0], [0, r], [-r * 0.8, 0]], false);
            ctx.strokeStyle = '#fff1c8'; ctx.lineWidth = 4;
            line(ctx, [[0, -r], [-r * 0.2, -r * 0.3], [r * 0.25, 0], [-r * 0.1, r]]);
            line(ctx, [[-r * 0.8, 0], [0, -r * 0.15], [r * 0.8, r * 0.2]]);
            halo(ctx, r * (1 + progress * 0.4), 5, 0, true);
        } else if (skill === 'meteor') {
            ctx.beginPath(); ctx.ellipse(0, r * 0.25, r * 0.65, r * 0.3, 0, 0, TAU); strokeEdge(ctx);
            polygon(ctx, [[-r * 0.45, r * 0.25], [-r * 0.3, -r * bloom], [r * 0.1, -r * 1.2 * bloom], [r * 0.45, -r * 0.7], [r * 0.5, r * 0.25]]);
            ctx.strokeStyle = '#eee4c9'; line(ctx, [[r * 0.1, -r * 1.2 * bloom], [r * 0.05, r * 0.25]]);
            for (let i = 0; i < 5; i++) { const a = i * TAU / 5; line(ctx, [[Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.5], [Math.cos(a + 0.12) * r, Math.sin(a + 0.12) * r * 0.8]]); }
        } else if (skill === 'siphon') {
            const radius = r * 0.5;
            polygon(ctx, Array.from({ length: 6 }, (_, i) => [Math.cos(i * TAU / 6) * radius, Math.sin(i * TAU / 6) * radius]), false);
            halo(ctx, r * 0.7, 6, phase, true);
            line(ctx, [[-15, 0], [15, 0]]); line(ctx, [[0, -15], [0, 15]]);
            for (let i = 0; i < 6; i++) { const a = i * TAU / 6; line(ctx, [[Math.cos(a) * radius * 0.6, Math.sin(a) * radius * 0.6], [Math.cos(a) * radius, Math.sin(a) * radius]]); }
        } else if (skill === 'nullwave') {
            const inner = item.inner ?? r * 0.4, outer = Math.max(inner + 1, r * bloom);
            for (let i = 0; i < 12; i++) {
                const a = i * TAU / 12;
                polygon(ctx, [[Math.cos(a) * inner, Math.sin(a) * inner], [Math.cos(a) * outer, Math.sin(a) * outer], [Math.cos(a + 0.3) * outer, Math.sin(a + 0.3) * outer], [Math.cos(a + 0.3) * inner, Math.sin(a + 0.3) * inner]], false);
            }
        } else if (skill === 'nova') {
            for (const size of [0.5, 1]) polygon(ctx, Array.from({ length: 8 }, (_, i) => [Math.cos(i * TAU / 8) * r * bloom * size, Math.sin(i * TAU / 8) * r * bloom * size]), false);
            halo(ctx, r * bloom, 8, 0, true);
        } else if (skill === 'guard') {
            polygon(ctx, [[-r * 0.5, -r * 0.55], [r * 0.5, -r * 0.55], [r * 0.6, r * 0.1], [0, r * 0.65], [-r * 0.6, r * 0.1]], false);
            for (const x of [-0.25, 0.25]) { line(ctx, [[r * x, -r * 0.4], [r * x, r * 0.2]]); ring(ctx, r * x, -r * 0.4, 4); }
            halo(ctx, r * 0.8, 6, 0, true);
        }
    }
    ctx.restore();
}
