import { loadSvgArt, applySvgTransform, blendSvgTransform, smoothSvgPose, drawSvgLayers } from './arpg-svg-art.js';
export const HERO_SVG_FPS = 60;
export const HERO_SVG_URLS = Object.fromEntries(['knight', 'ranger', 'warden', 'sorcerer'].map(id =>
    [id, new URL(`../images/sprites/heroes/${id}/${id}.svg`, import.meta.url).href]));
const loaded = new Map(), pending = new Map(), observations = new WeakMap();
const durations = { attack: 0.5, cast: 0.5, guard: 0.5, dodge: 0.5, flask: 0.5, hurt: 1 / 3 };
export function loadHeroSvg(id) {
    if (!HERO_SVG_URLS[id]) return Promise.resolve(null);
    if (!pending.has(id)) pending.set(id, loadSvgArt(HERO_SVG_URLS[id], { crop: true }).then(art => {
        if (art?.fps === HERO_SVG_FPS) { loaded.set(id, art); return art; }
        return null;
    }));
    return pending.get(id);
}
export function heroSvgFrame(actor, time, reduced = false) {
    const frame = Math.floor(Math.max(0, Number.isFinite(time) ? time : 0) * HERO_SVG_FPS + 1e-8);
    const dead = actor.health <= 0;
    let previous = observations.get(actor);
    if (!previous || frame < previous.frame) previous = { frame: -1, timers: {}, starts: {}, health: actor.health };
    if (previous.frame === frame && previous.reduced === reduced && previous.dead === dead) return previous.sample;
    const sampledTime = frame / HERO_SVG_FPS;
    for (const [timer, action] of [['swing', 'attack'], ['casting', 'cast'], ['guarding', 'guard'], ['rolling', 'dodge'], ['potion', 'flask']]) {
        const value = actor[timer] || 0;
        if (value > (previous.timers[timer] || 0)) previous.starts[action] = sampledTime;
        previous.timers[timer] = value;
    }
    if (actor.health < previous.health) previous.starts.hurt = sampledTime;
    let action = Math.hypot(actor.vx || 0, actor.vy || 0) > 1 ? 'walk' : 'idle', progress = 0;
    for (const candidate of ['dodge', 'hurt', 'flask', 'guard', 'cast', 'attack']) {
        const start = previous.starts[candidate], duration = durations[candidate];
        if (start !== undefined && (sampledTime - start < duration || candidate === 'guard' && actor.guarding > 0)) {
            action = candidate; progress = Math.min(1, (sampledTime - start) / duration); break;
        }
    }
    if (dead) { action = 'death'; progress = 1; }
    const sample = { action, progress: reduced && action !== 'death' ? 0 : progress, time: reduced ? 0 : sampledTime };
    Object.assign(previous, { frame, health: actor.health, reduced, dead, sample });
    observations.set(actor, previous);
    return sample;
}
export function heroSvgPose(art, sample) {
    if (sample.action === 'idle') return { root: [0, 0, Math.sin(sample.time * 2.5) * 2], cape: [Math.sin(sample.time * 2) * 1.5] };
    const pair = art.poses[sample.action];
    if (!pair) return {};
    let from = pair[0], to = pair[1];
    let t = sample.action === 'walk' ? (Math.sin(sample.time * 8) + 1) / 2 : sample.progress;
    if (!['walk', 'guard', 'death'].includes(sample.action)) {
        if (t < 0.25) { to = pair[0]; from = {}; t /= 0.25; }
        else if (t < 0.6) t = (t - 0.25) / 0.35;
        else { from = pair[1]; to = {}; t = (t - 0.6) / 0.4; }
    }
    const eased = sample.action === 'walk' ? t : t * t * (3 - 2 * t);
    const upright = values => values && sample.action !== 'death'
        ? [Math.max(-15, Math.min(15, values[0] || 0)), ...values.slice(1)] : values;
    const pose = Object.fromEntries(Array.from(new Set([...Object.keys(from), ...Object.keys(to)]), part =>
        [part, blendSvgTransform(part === 'root' ? upright(from[part]) : from[part],
            part === 'root' ? upright(to[part]) : to[part], eased)]));
    return pose;
}
export function drawHeroSvg(ctx, actor, id, time, reduced, underlay = null) {
    void loadHeroSvg(id);
    const art = loaded.get(id);
    if (!art) return false;
    const sample = heroSvgFrame(actor, time, reduced), pose = heroSvgPose(art, sample);
    ctx.save();
    if (actor.invulnerable > 0) ctx.globalAlpha *= reduced ? 0.8 : 0.8 + Math.sin(sample.time * 18) * 0.12;
    underlay?.();
    const facing = sample.action === 'dodge' ? Math.atan2(actor.rollY || 0, actor.rollX || 0) : actor.facing ?? Math.PI / 2;
    const mirror = Math.cos(facing) < -0.01 ? -1 : 1;
    // Upright sprites in a top-down arena face left/right; they never spin with world-space aim.
    ctx.scale(mirror, 1);
    ctx.scale(art.scale, art.scale); ctx.translate(-art.anchor[0], -art.anchor[1]);
    if (sample.action === 'attack' || sample.action === 'cast') {
        const weapon = pose.weapon || [0, 0, 0, 1, 1];
        const aimTilt = Math.sin(actor.weaponFacing ?? facing) * mirror * 18;
        pose.weapon = [weapon[0] + aimTilt, ...weapon.slice(1)];
    }
    if (id === 'ranger') {
        const weapon = pose.weapon || [0, 0, 0, 1, 1], pull = pose.bowstring || [0, 0, 0, 1, 1];
        pose.bowstring = weapon.map((value, i) => i < 3 ? value + pull[i] : value * pull[i]);
    }
    const displayed = smoothSvgPose(actor, pose, sample.time, reduced || sample.action === 'death');
    applySvgTransform(ctx, displayed.root, art.anchor);
    drawSvgLayers(ctx, art, displayed, part => part !== 'flask' || sample.action === 'flask');
    ctx.restore();
    return true;
}
