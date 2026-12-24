export function drawFlightShadow(ctx, shot, radius) {
    ctx.fillStyle = '#06081070';
    ctx.beginPath(); ctx.ellipse(shot.x, shot.y, radius, 3, Math.atan2(shot.vy, shot.vx), 0, Math.PI * 2); ctx.fill();
}

export function positionArrow(ctx, shot, player, grip) {
    const angle = Math.atan2(shot.vy, shot.vx);
    const distance = Math.hypot(shot.x - player.x, shot.y - player.y);
    const launch = shot.bounced ? 0 : Math.max(0, 1 - distance / 105) ** 2;
    const dx = grip[0] + Math.cos(angle) * 14;
    const dy = grip[1] + Math.sin(angle) * 14;
    ctx.translate(shot.x + dx * launch, shot.y - 20 + (dy + 20) * launch);
    ctx.rotate(angle);
}

const facets = {
    shield: 'M0 0L-5 -10L-20 -7L-23 0L-20 7L-5 10Z M-5 0L-10 5L-15 0L-10 -5Z',
    lightning: 'M0 0L-18 -9L-14 -2L-34 -6L-12 8L-16 1Z',
    lance: 'M0 0L-24 -6L-18 -1L-37 0L-18 1L-24 6Z M-19 -9L-9 -5L-15 -4Z M-19 9L-9 5L-15 4Z',
    volley: 'M0 0L-13 -4L-28 0L-13 4Z M-7 -5L-21 -11L-30 -8Z M-7 5L-21 11L-30 8Z',
    gale: 'M0 0Q-10 -13 -33 -5Q-16 -6 -10 -1L-27 4Q-12 8 0 0Z',
    fang: 'M0 0L-9 -9L-26 -6L-14 0L-26 6L-9 9Z',
    fire: 'M0 0Q-6 -8 -21 -6L-15 -3Q-24 0 -31 -4Q-20 7 -11 4L-15 7Q-4 6 0 0Z',
    splash: 'M0 0Q-13 -12 -24 1Q-18 -2 -14 1Q-7 8 0 0Z M-18 5Q-27 1 -27 6Q-24 9 -18 5Z',
    quake: 'M0 0L-6 -7 -14 -6 -11 -2 -24 -4 -18 4 -8 7Z M-22 6L-29 2 -26 8Z',
    ice: 'M0 0L-21 -8 -15 -2 -31 0 -14 3 -18 8Z',
    rune: 'M0 0L-9 -7 -18 0 -9 7Z M-14 -7L-24 0 -14 7 -29 0Z',
    void: 'M0 0Q-20 -16 -30 2Q-16 -9 -9 0Q-19 8 -26 4Q-16 15 0 0Z',
    leaf: 'M0 0Q-9 -12 -23 -4L-17 -2 -28 5Q-10 9 0 0Z',
    arrow: 'M0 0L-17 -7 -13 -2 -33 0 -13 2 -17 7Z',
    cross: 'M-5 -7H-10V-3H-15V3H-10V7H-5V3H0V-3H-5Z'
};
const paths = new Map();
function path(data) {
    if (!paths.has(data)) paths.set(data, new Path2D(data));
    return paths.get(data);
}

export function drawFacet(ctx, style, color, core, scale = 1) {
    if (typeof Path2D !== 'function') return;
    const shard = path(facets[style]);
    ctx.save(); ctx.scale(scale, scale);
    ctx.lineJoin = 'miter'; ctx.miterLimit = 2; ctx.lineWidth = 3.4; ctx.strokeStyle = '#100b1c'; ctx.stroke(shard);
    ctx.fillStyle = color; ctx.fill(shard);
    ctx.strokeStyle = core; ctx.lineWidth = 1.35; ctx.stroke(shard);
    ctx.fillStyle = core; ctx.fill(path('M-1 0L-9 -2 -15 0 -8 1Z'));
    ctx.restore();
}

// Local coordinates: +X follows a lane or bisects a sector. Keep clear centers clipped out.
export function drawWavefront(ctx, style, color, core, reach, progress, arc = Math.PI, inner = 0, width = 0) {
    if (typeof Path2D !== 'function' || reach <= inner) return;
    const t = 1 - (1 - Math.min(1, Math.max(0, progress) / 0.68)) ** 2;
    const travel = style === 'void' && !width ? 1 - t : t;
    const head = inner + (reach - inner) * travel;
    ctx.save(); ctx.beginPath();
    if (width) {
        ctx.rect(0, -width / 2, reach, width); ctx.clip();
        ctx.scale(head / 100, width / 20);
        ctx.fillStyle = color; ctx.globalAlpha *= 0.82;
        ctx.fill(path('M0 0Q48 -2 72 -9L61 -4 100 0 70 8 73 4Z'));
        ctx.fillStyle = core; ctx.fill(path('M0 0L84 -1 100 0 79 1Z'));
        ctx.restore(); ctx.save(); ctx.translate(head, 0);
        drawFacet(ctx, style, color, core, Math.min(1.6, width / 18, head / 34));
    } else {
        ctx.arc(0, 0, reach, -arc, arc);
        if (inner) ctx.arc(0, 0, inner, arc, -arc, true);
        else ctx.lineTo(0, 0);
        ctx.closePath(); ctx.clip();
        const count = arc < Math.PI ? 3 : 6, step = 2 * arc / count;
        ctx.rotate(-arc);
        for (let i = 0; i < count; i++) {
            ctx.beginPath(); ctx.arc(0, 0, head, 0, step * 0.96);
            ctx.arc(0, 0, Math.max(inner, head * 0.88), step * 0.96, step * 0.62, true);
            ctx.closePath(); ctx.fillStyle = color; ctx.fill();
            ctx.strokeStyle = '#100b1cc9'; ctx.lineWidth = 4; ctx.stroke();
            ctx.strokeStyle = core; ctx.lineWidth = 1.6; ctx.stroke();
            ctx.save(); ctx.rotate(step * (0.24 + 0.46 * t)); ctx.translate(head, 0);
            drawFacet(ctx, style, color, core, Math.min(1.25, reach / 70)); ctx.restore();
            ctx.rotate(step);
        }
    }
    ctx.restore();
}

// Reuse the current path for the rim and highlight so both follow the exact same geometry.
export function strokeEdge(ctx, highlight = '#fff5d9') {
    const width = ctx.lineWidth, color = ctx.strokeStyle;
    if (width >= 2) {
        ctx.lineWidth = width + 3; ctx.strokeStyle = '#100b1cc9'; ctx.stroke();
        ctx.lineWidth = width; ctx.strokeStyle = color;
    }
    ctx.stroke();
    if (width < 1.6) return;
    ctx.lineWidth = Math.min(1.5, width * 0.36);
    ctx.strokeStyle = highlight;
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
}

export function strokeWarning(ctx) {
    const width = ctx.lineWidth, color = ctx.strokeStyle;
    ctx.lineWidth = width + 2.5;
    ctx.strokeStyle = '#130f20bb';
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
}

export function drawLaneMarks(ctx, length, width) {
    const h = Math.min(8, width * 0.3);
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 34; x < length - 6; x += 58) {
        ctx.moveTo(x - h, -h); ctx.lineTo(x, 0); ctx.lineTo(x - h, h);
    }
    strokeWarning(ctx);
    ctx.restore();
}

// Local origin is the projectile centre, with positive X along its velocity.
export function drawBoltTrail(ctx, color, core, length, lite) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(-length, 0); ctx.lineTo(-5, -5);
    ctx.lineTo(0, 0); ctx.lineTo(-5, 5); ctx.closePath();
    ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = '#120e20'; ctx.stroke();
    if (!lite) {
        ctx.beginPath(); ctx.moveTo(-length * 0.72, 0); ctx.lineTo(0, 0);
        ctx.moveTo(-length * 0.56, -6); ctx.lineTo(-9, -4);
        ctx.moveTo(-length * 0.56, 6); ctx.lineTo(-9, 4);
        ctx.strokeStyle = core; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.restore();
}

export function drawEnemyBolt(ctx, bolt, lite) {
    ctx.save(); ctx.translate(bolt.x, bolt.y); ctx.rotate(Math.atan2(bolt.vy, bolt.vx));
    drawBoltTrail(ctx, '#ff517c', '#ffe3d5', 34, lite);
    if (!lite) drawFacet(ctx, 'fire', '#c32555', '#ffdbb8');
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(2, -8); ctx.lineTo(-6, -5);
    ctx.lineTo(-9, 0); ctx.lineTo(-6, 5); ctx.lineTo(2, 8); ctx.closePath();
    ctx.fillStyle = '#e12d61'; ctx.fill(); ctx.strokeStyle = '#170c20'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ff9ea0'; ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(2, -7); ctx.lineTo(8, 0); ctx.fill();
    ctx.fillStyle = '#fff8ee'; ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(1, -4);
    ctx.lineTo(6, 0); ctx.lineTo(1, 4); ctx.fill(); ctx.restore();
}
