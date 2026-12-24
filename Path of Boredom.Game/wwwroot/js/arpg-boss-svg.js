// SVG layers and authored poses are cached once; combat state is never modified by animation.
import { loadSvgArt, smoothSvgPose, blendSvgTransform, applySvgTransform } from './arpg-svg-art.js';
import { BOSS_PROFILES } from './arpg-boss-combat.js';
export const BOSS_SVG_FPS = 60;
const observations = new WeakMap();
const clamp = value => Math.max(0, Math.min(1, value));
export const BOSS_SVG_URLS = {
    hollow: new URL('../images/sprites/bosses/hollow_warden/hollow-warden.svg', import.meta.url).href,
    marsh: new URL('../images/sprites/bosses/mire_sovereign/mire-sovereign.svg', import.meta.url).href,
    citadel: new URL('../images/sprites/bosses/cinder_tyrant/cinder-tyrant.svg', import.meta.url).href,
    glacier: new URL('../images/sprites/bosses/glass_regent/glass-regent.svg', import.meta.url).href,
    archive: new URL('../images/sprites/bosses/nameless_archivist/nameless-archivist.svg', import.meta.url).href,
    rift: new URL('../images/sprites/bosses/unmaking/unmaking.svg', import.meta.url).href
};
const bosses = new Map(BOSS_PROFILES.map(({ id, recovery }) => [id, { url: BOSS_SVG_URLS[id], recovery }]));

export function loadBossSvg(id) {
    const boss = bosses.get(id);
    if (!boss?.url) return Promise.resolve(null);
    return boss.pending ??= loadSvgArt(boss.url, {
        width: 288, crop: true, flashColor: '#fff1c499'
    }).then(art => {
        if (art?.fps !== BOSS_SVG_FPS) return null;
        boss.artwork = art;
        art.parts = ['root', ...art.layers.map(layer => layer.id)];
        art.driftChannels = Object.entries(art.drift || {});
        if (art.grips) art.maulPivot = art.layers.find(layer => layer.id === 'maul').pivot;
        return art;
    });
}

export function bossSvgFrame(actor, time, reduced, recovery) {
    const frame = Math.floor(Math.max(0, Number.isFinite(time) ? time : 0) * BOSS_SVG_FPS + 1e-8);
    let previous = observations.get(actor);
    if (!previous || frame < previous.frame) previous = { frame: -1, winding: 0, swing: 0, releasedAt: -Infinity };
    if (previous.frame === frame && previous.reduced === reduced) return previous.pose;
    const sampledTime = frame / BOSS_SVG_FPS;
    const winding = Math.max(actor.winding || 0, actor.attackWindup || 0);
    const swing = actor.swing || 0;
    if (swing > previous.swing || (previous.winding > 0 && winding === 0)) {
        previous.releasedAt = sampledTime - (swing > 0 ? Math.max(0, 0.3 - swing) : 0);
    }
    const elapsed = sampledTime - previous.releasedAt;
    const pattern = [1, 2, 3].includes(actor.combat?.pattern) ? actor.combat.pattern : 1;
    let pose;
    if (reduced) pose = { state: 'idle', pattern, progress: 0, time: 0, moving: false };
    else if (winding > 0) pose = { state: 'windup', pattern, progress: clamp(1 - winding / 1.1), time: sampledTime, moving: false };
    else if (elapsed < recovery) pose = { state: 'release', pattern, progress: clamp(elapsed / recovery), time: sampledTime, moving: false };
    else pose = { state: 'idle', pattern, progress: 0, time: sampledTime, moving: !!actor.moving && !(actor.combat?.rest > 0) };
    Object.assign(previous, { frame, winding, swing, pose, reduced });
    observations.set(actor, previous);
    return pose;
}

const mix = blendSvgTransform;
const ease = value => value * value * (3 - 2 * value);
export function bossLayerTransform(poses, part, sample) {
    const prefix = poses.attacks[sample.pattern - 1];
    const idle = poses.idle[part];
    const start = poses.strikeStart?.[sample.pattern - 1];
    if (start !== undefined && sample.state !== 'idle') {
        const raised = poses[`${prefix}Windup`][part], hit = poses[`${prefix}Impact`][part];
        const t = sample.progress;
        if (sample.state === 'release') return mix(hit, idle, ease(clamp((t - 0.1) / 0.9)));
        if (t < start) return mix(idle, raised, ease(clamp(t / (start - 0.1))));
        return mix(raised, hit, ease((t - start) / (1 - start)));
    }
    if (sample.state === 'windup') return mix(idle, poses[`${prefix}Windup`][part], ease(sample.progress));
    if (sample.state === 'release') {
        const t = sample.progress;
        return t < 0.2 ? mix(poses[`${prefix}Windup`][part], poses[`${prefix}Impact`][part], ease(t / 0.2))
            : mix(poses[`${prefix}Impact`][part], idle, ease((t - 0.2) / 0.8));
    }
    if (sample.moving) return mix(poses.walkA[part], poses.walkB[part], (Math.sin(sample.time * 7) + 1) / 2);
    return idle ? [...idle] : [0, 0, 0];
}

export function drawBossSvg(ctx, actor, id, time, reduced = false) {
    const boss = bosses.get(id);
    if (!boss) return false;
    const artwork = boss.artwork;
    if (!artwork) { void loadBossSvg(id); return false; }
    const pose = bossSvgFrame(actor, time, reduced, boss.recovery);
    const target = Object.fromEntries(artwork.parts.map(part =>
        [part, bossLayerTransform(artwork.poses, part, pose)]));
    if (!reduced) {
        const weight = pose.state === 'windup' ? 1 - ease(pose.progress)
            : pose.state === 'release' ? ease(clamp((pose.progress - 0.2) / 0.8)) : 1;
        for (const [part, [angle, x, y, phase]] of artwork.driftChannels) {
            const wave = weight * Math.sin(pose.time * 2.1 + phase);
            target[part][0] += angle * wave;
            target[part][1] += x * wave;
            target[part][2] += y * wave;
        }
    }
    const displayed = smoothSvgPose(actor, target, pose.time, reduced);
    ctx.save();
    ctx.scale(artwork.scale, artwork.scale);
    ctx.translate(-artwork.anchor[0], -artwork.anchor[1]);
    applySvgTransform(ctx, displayed.root, artwork.anchor);
    for (const layer of artwork.layers) {
        ctx.save();
        const grip = artwork.grips?.[layer.id];
        if (grip) {
            // Fit each sleeve from its fixed shoulder to the hand on the blended maul.
            const [angle, x, y] = displayed.maul;
            const radians = (angle + artwork.maulAngle) * Math.PI / 180;
            const [sx, sy] = layer.pivot;
            const dx = artwork.maulPivot[0] + x + Math.cos(radians) * grip[0] - sx;
            const dy = artwork.maulPivot[1] + y + Math.sin(radians) * grip[0] - sy;
            ctx.translate(sx, sy); ctx.rotate(Math.atan2(-dx, dy));
            ctx.scale(1, Math.hypot(dx, dy) / grip[1]); ctx.translate(-sx, -sy);
        } else applySvgTransform(ctx, displayed[layer.id], layer.pivot);
        ctx.drawImage(actor.flash > 0 ? layer.flash : layer.image, ...layer.bounds);
        ctx.restore();
    }
    ctx.restore();
    return true;
}
