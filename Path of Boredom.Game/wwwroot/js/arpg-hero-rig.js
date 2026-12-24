import { heroSvgFrame } from './arpg-hero-svg.js';
import { angleDifference } from './arpg-facing.js';

// Model space is horizontal X/Y with Z up. The arena camera never rotates or rolls.
export const HERO_CAMERA = Object.freeze({ ground: 0.62, height: Math.sqrt(1 - 0.62 ** 2) });
export const HERO_RIG_PROFILES = {
    knight: { armor: '#647a70', dark: '#24352f', cloth: '#8b452c', trim: '#bda36c', glow: '#ffc978', width: 1, metal: 0.7 },
    ranger: { armor: '#5c7145', dark: '#273929', cloth: '#354d35', trim: '#a69c68', glow: '#c6f2ba', width: 0.91, metal: 0.25 },
    warden: { armor: '#505b65', dark: '#20252c', cloth: '#263848', trim: '#aa9166', glow: '#b3e8ff', width: 1.17, metal: 0.88 },
    sorcerer: { armor: '#64507f', dark: '#1a1725', cloth: '#352a48', trim: '#ac9478', glow: '#d5afff', width: 0.96, metal: 0.4 }
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const size = length(a); return size > 1e-8 ? mul(a, 1 / size) : [0, 0, 1]; };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const yawPoint = (p, yaw) => [p[0] * Math.cos(yaw) - p[1] * Math.sin(yaw), p[0] * Math.sin(yaw) + p[1] * Math.cos(yaw), p[2]];
export const projectHeroPoint = p => [p[0], p[1] * HERO_CAMERA.ground - p[2] * HERO_CAMERA.height,
    p[1] * HERO_CAMERA.height + p[2] * HERO_CAMERA.ground];

export function solveHeroLimb(root, target, upper, lower, pole) {
    const direction = unit(sub(target, root));
    const reach = clamp(length(sub(target, root)), Math.abs(upper - lower) + 0.001, upper + lower - 0.001);
    const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
    let bend = sub(sub(pole, root), mul(direction, dot(sub(pole, root), direction)));
    if (length(bend) < 1e-6) bend = cross(direction, Math.abs(direction[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
    const joint = add(add(root, mul(direction, along)), mul(unit(bend), Math.sqrt(Math.max(0, upper * upper - along * along))));
    return [root, joint, add(root, mul(direction, reach))];
}

const actors = new WeakMap();
// Both wrists must be reachable without changing the spacing along the handle.
function pairedGrip(shoulders, target, offset) {
    const second = sub(shoulders[1], offset);
    const center = mix(shoulders[0], second, 0.5);
    const delta = sub(target, center), half = sub(center, shoulders[0]);
    const a = dot(delta, delta), b = Math.abs(dot(delta, half));
    const budget = 26.4 ** 2 - dot(half, half);
    const grip = a + 2 * b <= budget ? target : add(center, mul(delta, budget / (Math.sqrt(b * b + a * budget) + b)));
    return [grip, add(grip, offset)];
}

function actionHand(rest, anticipation, impact, progress) {
    if (progress < 0.25) return mix(rest, anticipation, ease(progress / 0.25));
    if (progress < 0.6) return mix(anticipation, impact, ease((progress - 0.25) / 0.35));
    return mix(impact, rest, ease((progress - 0.6) / 0.4));
}

// Keep the projected angle continuous across the +/-PI seam and interrupted recoveries.
function meleePose(state, heavy, action, p, yaw, aim, dt) {
    const rest = -Math.PI / 2 - (heavy ? 0.8 : 1.02) * Math.cos(yaw) - 0.4 * Math.sin(yaw);
    const previous = state.bladeAngle ?? rest;
    const striking = action === 'attack' || action === 'cast';
    if (!striking) state.stroke = null;
    else if (!state.stroke || state.stroke.action !== action || p < state.stroke.progress) {
        const side = angleDifference(aim, previous) >= 0 ? 1 : -1;
        state.stroke = { action, side, aim, start: previous, depth: state.bladeDepth ?? 0.46 };
    }
    const ready = state.readyAngle ?? rest;
    state.readyAngle = ready + angleDifference(ready, rest);
    let target = state.readyAngle, depth = 0.46, load = 0, sweep = 0;
    const stroke = state.stroke;
    if (stroke) {
        stroke.progress = p;
        const windup = heavy ? 4 / 15 : 3 / 15;
        const finish = windup + 6 / 15;
        const lift = ease(p / windup), recover = ease((p - finish) / (1 - finish));
        const arc = heavy ? 0.94 : 1.06;
        const travel = clamp((p - windup) / (finish - windup), 0, 1);
        sweep = (travel + ease(travel)) / 2;
        load = lift * (1 - recover);
        const near = stroke.start + angleDifference(stroke.start, stroke.aim + stroke.side * arc);
        const cut = near - 2 * stroke.side * arc * sweep;
        // Recover along the strike plane, never around the far side of the grip.
        const strike = stroke.start + (near - stroke.start) * lift + (cut - near);
        target = strike + (state.readyAngle - strike) * recover;
        depth = stroke.depth * (1 - lift) + 0.46 * recover + Math.sin(cut) * HERO_CAMERA.height * load;
    }
    const step = dt * (heavy ? 15 : 16.5);
    state.bladeAngle = previous + clamp(target - previous, -step, step);
    const lastDepth = state.bladeDepth ?? 0.46;
    state.bladeDepth = lastDepth + clamp(depth - lastDepth, -dt * 14, dt * 14);
    return { direction: state.bladeAngle, depth: state.bladeDepth, side: stroke?.side ?? 1, sweep, load, progress: p };
}

export function meleeStroke(actor) {
    const frame = actors.get(actor)?.frame;
    return frame?.sample.action === 'attack' ? frame.melee : null;
}

export function heroRigFrame(actor, id, time, reduced = false, poseFps = 60) {
    const profile = HERO_RIG_PROFILES[id];
    if (!profile) return null;
    const sample = heroSvgFrame(actor, time, reduced), clock = sample.time;
    let state = actors.get(actor);
    if (!state || state.id !== id || clock < state.time || state.reduced !== reduced) {
        state = { id, time: clock, phase: 0, speed: 0, yaw: Math.atan2(-Math.cos(actor.facing ?? Math.PI / 2), Math.sin(actor.facing ?? Math.PI / 2) / HERO_CAMERA.ground),
            position: [actor.x || 0, actor.y || 0], feet: [], hands: null, reduced };
    }
    if (state.frame && clock === state.time && state.frame.sample.action === sample.action) return state.frame;
    if (state.frame && state.frame.sample.action === sample.action && clock - state.time < 1 / poseFps - 1e-8) return state.frame;
    const dt = clamp(clock - state.time, 0, 0.1), resetFeet = clock - state.time > 0.25;
    const facing = sample.action === 'dodge' ? Math.atan2(actor.rollY || 0, actor.rollX || 0) : actor.facing ?? Math.PI / 2;
    const desiredYaw = Math.atan2(-Math.cos(facing), Math.sin(facing) / HERO_CAMERA.ground);
    const turn = Math.atan2(Math.sin(desiredYaw - state.yaw), Math.cos(desiredYaw - state.yaw));
    state.yaw += reduced ? turn : turn * -Math.expm1(-dt / 0.075);
    const yaw = state.yaw;
    const weaponFacing = actor.weaponFacing ?? facing;
    const desiredAim = Math.atan2(-Math.cos(weaponFacing), Math.sin(weaponFacing) / HERO_CAMERA.ground);
    const lastAim = state.frame?.aimYaw ?? desiredAim;
    const aimTurn = Math.atan2(Math.sin(desiredAim - lastAim), Math.cos(desiredAim - lastAim));
    const aimYaw = reduced ? desiredAim : lastAim + aimTurn * -Math.expm1(-dt / 0.045);
    const aimTwist = clamp(Math.atan2(Math.sin(aimYaw - yaw), Math.cos(aimYaw - yaw)), -Math.PI / 3, Math.PI / 3);
    const velocity = reduced || sample.action === 'death' ? [0, 0] : [actor.vx || 0, actor.vy || 0];
    const speed = Math.hypot(...velocity), walking = reduced ? 0 : clamp(speed / 95, 0, 1);
    const modelSpeed = Math.hypot(velocity[0], velocity[1] / HERO_CAMERA.ground);
    state.speed += (walking - state.speed) * -Math.expm1(-dt / 0.07);
    if (walking > 0.01 && !state.wasMoving) { state.phase = Math.PI / 2; state.feet = []; }
    state.wasMoving = walking > 0.01;
    state.phase += reduced ? 0 : modelSpeed * dt * Math.PI * 2 / 60;
    const position = Number.isFinite(actor.x) && Number.isFinite(actor.y) ? [actor.x, actor.y]
        : state.position.map((v, i) => v + velocity[i] * dt);
    const direction = modelSpeed > 1 ? velocity.map(v => v / modelSpeed) : [Math.cos(facing), Math.sin(facing)];
    const bodyWeight = state.speed, gait = Math.sin(state.phase);
    const active = reduced ? 'idle' : sample.action, p = sample.progress;
    const melee = id === 'knight' || id === 'warden';
    const cut = melee ? meleePose(state, id === 'warden', active, p, yaw, actor.attackFacing ?? weaponFacing, dt) : null;
    const exertion = ['attack', 'cast', 'guard'].includes(active) ? Math.sin(Math.PI * p) : 0;
    const attack = active === 'attack' || active === 'cast';
    const gripTarget = attack ? ease(p / 0.22) * ease((1 - p) / 0.28) : 0;
    const gripWeight = Math.max(gripTarget, (state.frame?.gripWeight || 0) * Math.exp(-dt / 0.035));
    const crouchTarget = active === 'dodge' ? Math.sin(Math.PI * p) * 9 : active === 'guard' ? 3 * ease(p) : 0;
    const crouch = Math.max(crouchTarget, (state.frame?.crouch || 0) * Math.exp(-dt / 0.055));
    const bob = reduced ? 0 : Math.cos(state.phase * 2) * bodyWeight * 0.7 + Math.sin(clock * 2.4) * 0.16;
    const lean = bodyWeight * 2.3 + exertion * 1.5 + crouch * 0.32;
    const shoulderTurn = cut ? cut.side * cut.load * (1 - 2 * cut.sweep) * 0.075 : active === 'attack' ? Math.sin(p * Math.PI * 2) * 0.15 : 0;
    const twist = gait * bodyWeight * 0.055 + shoulderTurn + aimTwist * exertion * 0.85;
    let pelvisLift = 12;
    const body = (point, attached = false) => {
        const z = point[2], upper = attached ? 1 : clamp((z - 30) / 25, 0, 1);
        const q = yawPoint([point[0] * profile.width, point[1], z], twist * upper);
        q[0] += gait * bodyWeight * 0.45 * z / 70;
        q[1] += lean * z / 70;
        q[2] += (pelvisLift + bob - crouch) * Math.min(1, z / 30);
        return yawPoint(q, yaw);
    };
    const feet = [-1, 1].map((side, index) => {
        const cycle = state.phase / (Math.PI * 2) + index * 0.5, fraction = cycle - Math.floor(cycle);
        const sideOffset = yawPoint([side * 6 * profile.width, 0, 0], state.yaw);
        const lead = 16.5 * bodyWeight;
        const landing = [position[0] + sideOffset[0] + direction[0] * lead,
            position[1] + sideOffset[1] * HERO_CAMERA.ground + direction[1] * lead];
        let foot = state.feet[index];
        if (!foot || resetFeet) {
            const offset = fraction < 0.55 ? lead * (1 - 2 * fraction / 0.55) : -lead;
            foot = { planted: [position[0] + sideOffset[0] + direction[0] * offset,
                position[1] + sideOffset[1] * HERO_CAMERA.ground + direction[1] * offset], stance: fraction < 0.55 };
        }
        let world, height = 0;
        if (walking < 0.01) {
            if (foot.current) foot.planted = foot.current;
            const rest = [position[0] + sideOffset[0], position[1] + sideOffset[1] * HERO_CAMERA.ground];
            const settle = reduced ? 1 : -Math.expm1(-dt / 0.1);
            foot.planted = mix(foot.planted, rest, settle);
            world = foot.planted;
            height = (foot.height || 0) * (1 - settle);
        } else if (fraction < 0.55) {
            if (!foot.stance) foot.planted = landing;
            world = foot.planted;
        } else {
            const swing = (fraction - 0.55) / 0.45;
            world = mix(foot.planted, landing, ease(swing));
            height = Math.sin(Math.PI * swing) * 7 * bodyWeight;
        }
        foot.stance = fraction < 0.55;
        foot.current = world;
        foot.height = height;
        state.feet[index] = foot;
        return { point: [world[0] - position[0], (world[1] - position[1]) / HERO_CAMERA.ground, height + 3], planted: world.slice(), stance: foot.stance && walking > 0.01 };
    });
    if (bodyWeight > 0.01) {
        let supportHeight = Infinity;
        for (let i = 0; i < 2; i++) {
            const hip = body([(i * 2 - 1) * 5.5, 0, 31]), foot = feet[i].point;
            const horizontal = (hip[0] - foot[0]) ** 2 + (hip[1] - foot[1]) ** 2;
            supportHeight = Math.min(supportHeight, foot[2] + Math.sqrt(Math.max(1, 40 ** 2 - horizontal)));
        }
        pelvisLift = clamp(supportHeight - 31 - bob, 0, 12);
    }
    const legs = [-1, 1].map((side, index) => solveHeroLimb(body([side * 5.5, 0, 31]), feet[index].point, 20.5, 20.5, body([side * 7, 18, 18])));
    const restWeapon = melee ? [-3, 15, 45] : id === 'ranger' ? [-3, 18, 46] : [-16, 1 + gait * bodyWeight * 3, 34];
    const restOffhand = [16, 1 - gait * bodyWeight * 3, 34];
    let weapon = restWeapon, offhand = restOffhand;
    if (attack) {
        if (id === 'ranger') {
            weapon = actionHand(restWeapon, [-7, 19, 52], [-6, 23, 52], p);
            offhand = actionHand(restOffhand, [1, 1, 54], [5, -3, 54], p);
        } else if (id === 'sorcerer') {
            weapon = actionHand(restWeapon, [-16, 2, 45], [-16, 13, 51], p);
            offhand = actionHand(restOffhand, [15, 5, 52], [16, 21, 48], p);
        } else {
            const heavy = id === 'warden';
            const across = cut.side * (2 * cut.sweep - 1);
            weapon = mix(restWeapon, [-3 + across * 5, 16, 46 + (1 - cut.sweep) * (heavy ? 6 : 4)], cut.load);
        }
    } else if (active === 'guard') {
        weapon = mix(restWeapon, [-10, 14, 50], ease(p)); offhand = mix(restOffhand, [10, 14, 50], ease(p));
    } else if (active === 'flask') offhand = actionHand(restOffhand, [7, 11, 62], [6, 9, 63], p);
    else if (active === 'hurt') {
        weapon = mix(restWeapon, [-18, -3, 38], Math.sin(p * Math.PI)); offhand = mix(restOffhand, [18, -3, 38], Math.sin(p * Math.PI));
    }
    const targets = [body(weapon, true), body(offhand, true)], amount = reduced ? 1 : -Math.expm1(-dt / 0.035);
    const drawWeight = id === 'ranger' && attack ? ease(p / 0.34) * (1 - ease((p - 0.46) / 0.12)) : 0;
    state.hands = state.hands ? state.hands.map((v, i) => mix(v, targets[i], amount)) : targets;
    const shoulders = [body([-12.5, 0, 51], true), body([12.5, 0, 51], true)];
    let axis, offset, bowYaw;
    if (melee) {
        const heavy = id === 'warden';
        const { direction, depth } = cut;
        const down = Math.sin(direction);
        axis = unit(add([Math.cos(direction), down * HERO_CAMERA.ground, -down * HERO_CAMERA.height], mul(camera, depth)));
        offset = mul(axis, heavy ? -8 : -6);
    } else if (id === 'ranger') {
        const turn = aimYaw - yaw;
        bowYaw = yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * gripWeight;
        offset = yawPoint([0, -6 - 15 * drawWeight, 0], bowYaw);
    }
    const wrists = offset && active !== 'flask' ? pairedGrip(shoulders, state.hands[0], offset) : state.hands;
    const arms = [-1, 1].map((side, i) => solveHeroLimb(shoulders[i], wrists[i], 12.5, 14, body([side * 28, -5, 42], true)));
    const frame = { id, profile, sample, time: clock, yaw, aimYaw, gripWeight, drawWeight, crouch, phase: state.phase, movement: bodyWeight, body, legs, arms, feet, dead: sample.action === 'death' };
    frame.weaponAxis = axis;
    frame.melee = cut;
    frame.bowYaw = bowYaw;
    state.time = clock; state.position = position; state.frame = frame;
    actors.set(actor, state);
    return frame;
}

const camera = [0, HERO_CAMERA.height, HERO_CAMERA.ground], light = unit([-0.5, -0.35, 0.9]);
const halfLight = unit(add(camera, light)), colors = new Map(), meshes = new WeakMap();
const sphereVertices = new Map();
function litColor(hex, normal, metal, emissive) {
    let rgb = colors.get(hex);
    if (!rgb) { rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); colors.set(hex, rgb); }
    const diffuse = Math.max(0, dot(normal, light));
    const rim = (1 - Math.max(0, dot(normal, camera))) ** 3 * 0.12;
    const shine = Math.max(0, dot(normal, halfLight)) ** (metal > 0.5 ? 24 : 9) * metal * 95;
    const shade = emissive ? 1.15 : 0.37 + diffuse * 0.68 + rim, gloss = emissive ? 12 : shine;
    const r = Math.round(clamp(rgb[0] * shade + gloss, 0, 255));
    const g = Math.round(clamp(rgb[1] * shade + gloss, 0, 255));
    const b = Math.round(clamp(rgb[2] * shade + gloss, 0, 255));
    return `rgb(${r},${g},${b})`;
}
function basis(direction) {
    const z = unit(direction), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], z));
    return [x, unit(cross(z, x)), z];
}
export function buildHeroRigMesh(frame, detail = 'balanced', trim = '') {
    detail = detail === 'high' || detail === 'low' || detail === 'mobile' ? detail : 'balanced';
    let cached = meshes.get(frame);
    if (cached?.trim !== trim) cached = null;
    if (cached?.[detail]) return cached[detail];
    const faces = [], { profile, body, id } = frame;
    const gilded = trim === '#f4d27a', frost = trim === '#9fe3ff', blood = trim === '#ff8fb1';
    const mantle = gilded ? '#8a5122' : frost ? '#245582' : blood ? '#821c40' : profile.cloth;
    const c = trim ? { ...profile, trim, glow: trim } : profile;
    const axes = [yawPoint([1, 0, 0], frame.yaw), yawPoint([0, 1, 0], frame.yaw), [0, 0, 1]];
    const death = p => frame.dead ? [p[0], p[1] - p[2] * 0.85, Math.max(1, 3 + p[1] * 0.08)] : p;
    function face(points, color, metal = 0, center = null, emissive = false) {
        if (frame.dead) points = points.map(death);
        const a = points[0], b = points[1], c = points[2];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let n = unit([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
        if (center) {
            let x = 0, y = 0, z = 0;
            for (const p of points) { x += p[0]; y += p[1]; z += p[2]; }
            const origin = frame.dead ? death(center) : center, count = points.length;
            if (n[0] * (x / count - origin[0]) + n[1] * (y / count - origin[1]) + n[2] * (z / count - origin[2]) < 0) n = mul(n, -1);
        }
        if (!center && dot(n, camera) < 0) n = mul(n, -1);
        if (dot(n, camera) < -0.01) return;
        const projected = points.map(projectHeroPoint);
        faces.push({ points: projected, depth: projected.reduce((sum, p) => sum + p[2], 0) / projected.length,
            color: litColor(color, n, metal, emissive) });
    }
    const offset = (center, p, orientation) => [
        center[0] + orientation[0][0] * p[0] + orientation[1][0] * p[1] + orientation[2][0] * p[2],
        center[1] + orientation[0][1] * p[0] + orientation[1][1] * p[1] + orientation[2][1] * p[2],
        center[2] + orientation[0][2] * p[0] + orientation[1][2] * p[1] + orientation[2][2] * p[2]];
    function ellipsoid(center, radii, color, metal = 0, orientation = axes, cut = null) {
        const rings = detail === 'high' ? 6 : detail === 'mobile' ? (Math.max(radii[0], radii[1], radii[2]) < 5 ? 2 : 3) : detail === 'low' ? 3 : 4;
        const sides = detail === 'high' ? 12 : detail === 'low' || detail === 'mobile' ? 6 : 8;
        const key = `${rings}:${sides}`;
        let sphere = sphereVertices.get(key);
        if (!sphere) {
            sphere = [];
            for (let i = 0; i <= rings; i++) for (let j = 0; j < sides; j++) {
                const latitude = Math.PI * (0.001 + 0.998 * i / rings), angle = j * Math.PI * 2 / sides;
                sphere.push([Math.sin(latitude) * Math.cos(angle), Math.sin(latitude) * Math.sin(angle), Math.cos(latitude)]);
            }
            sphereVertices.set(key, sphere);
        }
        const vertices = sphere.map(p => offset(center, [p[0] * radii[0], p[1] * radii[1], p[2] * radii[2]], orientation));
        const vertex = (i, j) => vertices[i * sides + j % sides];
        for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
            if (cut?.(i, j, rings, sides)) continue;
            face([vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1), vertex(i, j + 1)], color, metal, center);
        }
    }
    function bone(a, b, radius, color, metal = 0, flatten = 0.85) {
        ellipsoid(mix(a, b, 0.5), [radius, radius * flatten, length(sub(b, a)) / 2 + radius * 0.45], color, metal, basis(sub(b, a)));
    }
    function rod(a, b, radius, color, metal = 0.25) {
        const orientation = basis(sub(b, a)), center = mix(a, b, 0.5), ends = [a, b];
        const sides = detail === 'mobile' ? 3 : 6, angleStep = Math.PI * 2 / sides;
        for (let j = 0; j < sides; j++) {
            const point = (end, angle) => offset(ends[end], [Math.cos(angle) * radius, Math.sin(angle) * radius, 0], orientation);
            face([point(0, j * angleStep), point(1, j * angleStep), point(1, (j + 1) * angleStep), point(0, (j + 1) * angleStep)], color, metal, center);
        }
    }
    function box(center, radii, color, orientation = axes) {
        const vertices = Array.from({ length: 8 }, (_, i) => offset(center, radii.map((v, k) => (i & (1 << k) ? 1 : -1) * v), orientation));
        for (const indexes of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) face(indexes.map(i => vertices[i]), color, c.metal, center);
    }
    function gem(center, size, color) {
        const rim = [[-size, 0, 0], [0, size * 0.5, 0], [size, 0, 0], [0, -size * 0.5, 0]].map(p => add(center, yawPoint(p, frame.yaw)));
        for (let j = 0; j < 4; j++) {
            face([add(center, [0, 0, size * 1.5]), rim[j], rim[(j + 1) % 4]], color, 0.65, center, true);
            face([add(center, [0, 0, -size * 1.5]), rim[(j + 1) % 4], rim[j]], color, 0.65, center);
        }
    }
    function cloth(front) {
        const columns = !front && trim ? 8 : detail === 'high' ? 6 : detail === 'mobile' ? 3 : 4, rows = detail === 'high' ? 7 : detail === 'mobile' ? 4 : 5;
        const vertex = (row, column) => {
            const t = row / rows, x = column / columns * 2 - 1;
            const wave = frame.dead ? 0 : Math.sin(frame.phase - t * 3 + x) * frame.movement * t * 2 + Math.sin(frame.time * 2 - t * 4 + x) * t * 0.35;
            if (!front && trim) {
                const edge = Math.abs(x);
                const hem = gilded ? edge * 14 : frost ? (column % 2 ? 0 : 11) : 23 * Math.max(0, 1 - edge * 2) + edge * 5;
                return body([x * (15 + t * (frost ? 16 : 13)), -7 - t * (blood ? 19 : 13) + wave * 1.5,
                    54 - 51 * t + hem * t ** (frost ? 8 : 3)]);
            }
            return body([x * (front ? 6 + t * 2 : 12 + t * 8), (front ? 6.5 : -6 - t * 3) + wave,
                (front ? 31 : 53) * (1 - t) + 5 * t + (row === rows ? Math.sin(column * 7) * 2 : 0)]);
        };
        for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
            face([vertex(row, column), vertex(row + 1, column), vertex(row + 1, column + 1), vertex(row, column + 1)], front ? c.cloth : mantle);
            if (!front && trim && row === rows - 1) {
                face([vertex(rows, column), vertex(rows - 0.36, column), vertex(rows - 0.36, column + 1), vertex(rows, column + 1)], trim);
            }
        }
        if (front) for (let row = 0; row < rows; row++) {
            rod(vertex(row, 1), vertex(row + 1, 1), trim ? 0.48 : 0.22, c.trim);
            rod(vertex(row, columns - 1), vertex(row + 1, columns - 1), trim ? 0.48 : 0.22, c.trim);
        }
        if (front && id === 'warden') {
            const mark = (x, row) => add(vertex(row * rows, columns / 2 + x), yawPoint([0, 0.4, 0], frame.yaw));
            const enamel = trim || '#7793a8';
            face([mark(0, 0.09), mark(0.24, 0.33), mark(0, 0.91), mark(-0.24, 0.33)], enamel);
            face([mark(-0.9, 0.34), mark(0, 0.26), mark(0.9, 0.34), mark(0, 0.43)], enamel);
        }
    }
    cloth(false);
    for (let i = 0; i < 2; i++) {
        const [hip, knee, ankle] = frame.legs[i];
        bone(hip, knee, id === 'warden' ? 5.6 : 4.5, c.dark);
        bone(knee, ankle, id === 'warden' ? 4.6 : 3.7, c.armor, c.metal);
        ellipsoid(knee, [4.5, 4.1, 4.8], c.armor, c.metal);
        ellipsoid(mix(hip, knee, 0.48), [5, 4, 7.5], c.armor, c.metal, basis(sub(knee, hip)));
        const toe = add(ankle, yawPoint([0, 3.5, -1.5], frame.yaw));
        ellipsoid(toe, [4.2, 7.4, 3.1], c.dark, 0.3);
        ellipsoid(add(toe, [0, 0, 0.8]), [4, 6.7, 2.8], c.armor, c.metal);
        rod(add(knee, yawPoint([-2.8, 3, 0], frame.yaw)), add(knee, yawPoint([2.8, 3, 0], frame.yaw)), 0.55, c.trim);
    }
    ellipsoid(body([0, 0, 32]), [10.5 * c.width, 6.5, 7], c.dark);
    ellipsoid(body([0, 0, 44]), [11 * c.width, 7, 13], c.armor, c.metal);
    ellipsoid(body([0, 0, 52]), [12 * c.width, 6.5, 4.7], c.armor, c.metal);
    ellipsoid(body([0, 0, 32]), [11 * c.width, 7, 2.2], c.dark, 0.15);
    rod(body([-9, 5.2, 33]), body([0, 7, 31]), 0.7, c.trim);
    rod(body([0, 7, 31]), body([9, 5.2, 33]), 0.7, c.trim);
    gem(body([0, 7.2, id === 'sorcerer' ? 32 : 45]), 2.2, trim || c.glow);
    cloth(true);
    if (id === 'sorcerer') {
        for (let panel = 0; panel < 12; panel++) {
            const angle = panel * Math.PI / 6, next = (panel + 1) * Math.PI / 6;
            const v = (a, z, width) => body([Math.cos(a) * width, Math.sin(a) * width * 0.62, z]);
            face([v(angle, 32, 10), v(next, 32, 10), v(next, 7, 16), v(angle, 7, 16)], panel % 2 ? c.cloth : c.dark);
        }
        const stitch = (x, z) => body([x, 10.5 - (z - 7) * 0.14, z]);
        for (let z = 12; z < 30; z += 7) {
            face([stitch(0, z + 3.5), stitch(2, z), stitch(0, z - 3.5), stitch(-2, z)], trim || '#88719f');
            gem(stitch(0, z), 1, c.glow);
        }
    }
    const wristAxes = [];
    for (let i = 0; i < 2; i++) {
        const [shoulder, elbow, hand] = frame.arms[i], side = i === 0 ? -1 : 1;
        bone(shoulder, elbow, id === 'warden' ? 4.8 : 3.7, c.dark);
        bone(elbow, hand, id === 'warden' ? 4.1 : 3.3, c.armor, c.metal);
        ellipsoid(elbow, [3.3, 3, 3.3], c.dark, 0.3);
        ellipsoid(shoulder, [id === 'warden' ? 8 : 6.5, 6.5, 5.6], c.armor, c.metal);
        ellipsoid(add(shoulder, [0, 0, -1]), [id === 'warden' ? 8.3 : 6.7, 6.7, trim ? 2 : 1.4], c.trim, 0.6);
        if (trim) gem(add(shoulder, yawPoint([side * 3, 0, 5], frame.yaw)), id === 'warden' ? 3 : 2.4, trim);
        if (trim) {
            const flange = (x, y, z) => add(shoulder, yawPoint([side * x, y, z], frame.yaw));
            const tip = flange(frost ? 12 : 10, -3, frost ? 14 : blood ? -10 : 5);
            face([flange(0, 4, 4), flange(5, 6, -4), tip], mantle);
            face([flange(0, 4, 4), tip, flange(2, -5, 6)], trim);
            face([flange(2, -5, 6), tip, flange(5, -5, -4)], mantle);
        }
        const wristAxis = unit(sub(hand, elbow)); wristAxes.push(wristAxis);
        bone(mix(elbow, hand, 0.42), mix(elbow, hand, 0.86), id === 'warden' ? 4.3 : 3.4, c.armor, c.metal);
        ellipsoid(hand, [2.7, 2.5, 3.5], id === 'ranger' || id === 'sorcerer' ? '#b1aaa0' : c.armor, c.metal, basis(wristAxis));
        if (id === 'ranger') for (let leaf = 0; leaf < 3; leaf++) {
            const center = add(shoulder, yawPoint([side * leaf * 2.3, 3.5, 1 - leaf * 2], frame.yaw));
            const tip = add(center, yawPoint([side * 6, 0, -5], frame.yaw));
            face([add(center, [0, 0, 4]), add(center, yawPoint([-3, 2, 0], frame.yaw)), tip], c.armor, 0.2);
            face([add(center, [0, 0, 4]), tip, add(center, yawPoint([3, -1, 0], frame.yaw))], c.trim, 0.2);
        }
    }
    for (let ring = 0; ring < 3; ring++) {
        if (detail === 'mobile') {
            ellipsoid(body([0, 0, 55 - ring * 1.3]), [8.7 + ring, 6.7 + ring * 0.4, 1.2], c.cloth);
            continue;
        }
        for (let j = 0; j < 10; j++) {
            const point = a => body([Math.cos(a) * (7.5 + ring), Math.sin(a) * (5.5 + ring * 0.4), 55 - ring * 1.3]);
            rod(point(j * Math.PI / 5), point((j + 1) * Math.PI / 5), 1.2, c.cloth, 0);
        }
    }
    ellipsoid(body([0, 0, 57]), [3, 3, 3], c.dark);
    if (id === 'ranger' || id === 'sorcerer') {
        ellipsoid(body([0, 2.7, 64]), [4.8, 4.2, 6.3], '#1b1b22');
        ellipsoid(body([0, 4, 63.5]), [3.6, 3, 5.4], id === 'ranger' ? '#b5b69a' : '#aaa5b0', 0.05);
        ellipsoid(body([0, -0.3, 65.5]), [7.6, 6.8, 10], c.cloth, 0.05, axes,
            (i, j, rings, sides) => i > 1 && i < rings - 1 && Math.sin((j + 0.5) * Math.PI * 2 / sides) > 0.45);
        for (const side of [-1, 1]) rod(body([side * 5.5, 4.7, 68]), body([side * 4.7, 5, 59]), 0.38, c.trim);
        if (id === 'sorcerer') {
            const peak = body([0, -1, 79]);
            for (const side of [-1, 1]) face([peak, body([side * 7, 3, 68]), body([0, 7, 68])], c.cloth);
            gem(body([0, 7, 68]), 1.2, trim || c.glow);
        }
    } else {
        ellipsoid(body([0, 0, 64]), [6.8, 6.1, 8.4], c.armor, c.metal);
        ellipsoid(body([0, 5.3, 64]), [5.5, 1.5, 1.8], '#101c23', 0.1);
        rod(body([0, 5.4, 58]), body([0, 6.3, 70]), 0.55, c.trim);
        const visor = id === 'warden' ? c.glow : c.trim;
        rod(body([-4.7, 5.6, 66]), body([0, 6.9, 63]), 0.4, visor);
        rod(body([0, 6.9, 63]), body([4.7, 5.6, 66]), 0.4, visor);
        if (id === 'knight') {
            const trail = frame.movement * 4 + frame.gripWeight * 3;
            const a = body([0, -5, 70]), b = body([0, -3 - trail, 81]), d = body([0, 4, 72]);
            const tail = body([Math.sin(frame.phase) * frame.movement * 2, -12 - trail, 74 + trail * 0.4]);
            face([a, tail, b], '#892e20'); face([tail, add(b, [1.5, 0, 0]), b], '#df8542');
            face([a, b, d], c.cloth); face([add(a, [1.5, 0, 0]), add(b, [1.5, 0, 0]), d], '#b9663c');
        }
    }
    for (const side of [-1, 1]) ellipsoid(body([side * 2.2, 7.1, 64.2]), [1.05, 0.6, 0.55], c.glow, 0.6);
    const grip = frame.arms[0][2];
    const axis = frame.weaponAxis ?? wristAxes[0];
    const across = unit(cross(camera, axis));
    const weaponBasis = frame.weaponAxis ? [across, cross(axis, across), axis] : basis(axis);
    if (id === 'knight') {
        gem(add(grip, mul(axis, -10)), 1.65, trim || c.glow);
        rod(add(grip, mul(axis, -10)), add(grip, mul(axis, 6)), 1.2, '#4d3e2d');
        rod(add(add(grip, mul(axis, 5)), mul(weaponBasis[0], -6)), add(add(grip, mul(axis, 5)), mul(weaponBasis[0], 6)), 0.9, c.trim);
        const base = add(grip, mul(axis, 5.5)), point = add(grip, mul(axis, 32)), tip = add(grip, mul(axis, 39));
        const ridge = mul(weaponBasis[1], 1.1);
        for (const side of [-1, 1]) {
            const heel = add(base, mul(across, side * 3.2)), end = add(point, mul(across, side * 2.15));
            const steel = side < 0 ? '#9cbdd2' : '#fff6d9';
            face([heel, end, add(point, ridge), add(base, ridge)], steel, 0.9, null, side > 0);
            face([end, tip, add(point, ridge)], steel, 0.9, null, side > 0);
        }
    } else if (id === 'warden') {
        rod(add(grip, mul(axis, -13)), add(grip, mul(axis, 29)), 1.5, '#75684d');
        gem(add(grip, mul(axis, -13)), 1.8, c.trim);
        const head = add(grip, mul(axis, 27));
        box(head, [10, 5.5, 7], c.armor, weaponBasis);
        for (const side of [-1, 1]) {
            box(add(head, mul(weaponBasis[0], side * 9)), [0.8, 6, 7.4], c.trim, weaponBasis);
            gem(add(head, mul(weaponBasis[1], side * 5.7)), 2.7, c.glow);
        }
    } else if (id === 'ranger') {
        const drawing = frame.drawWeight > 0.001;
        const bowYaw = frame.bowYaw;
        const bend = frame.drawWeight;
        const bow = t => add(grip, yawPoint([0, -(8 + 4 * bend) * Math.abs(t) ** 1.6 + 2 * t ** 8, t * (24 - 2 * bend)], bowYaw));
        for (let j = 0; j < 10; j++) rod(bow(j / 5 - 1), bow((j + 1) / 5 - 1), j === 4 || j === 5 ? 1.35 : 0.95,
            j === 0 || j === 9 ? c.trim : '#93825b');
        const pull = add(grip, yawPoint([0, -6 - 15 * bend, 0], bowYaw));
        rod(bow(-1), pull, 0.16, '#d7dec2'); rod(pull, bow(1), 0.16, '#d7dec2');
        if (drawing) {
            const tip = add(pull, yawPoint([0, 33, 0], bowYaw));
            rod(pull, tip, 0.38, '#e2d4ac'); gem(tip, 1.25, c.glow);
        }
        for (let j = 0; j < 3; j++) rod(body([6 + j * 2, -7, 43]), body([4 + j * 2, -7, 64]), 0.35, c.trim);
    } else {
        const staffAxis = unit(yawPoint([-0.07, 0.06, 1], frame.yaw)), tip = add(grip, mul(staffAxis, 35));
        rod(add(grip, mul(staffAxis, -31)), add(grip, mul(staffAxis, 29)), 1.5, '#615365');
        for (const side of [-1, 1]) {
            const fork = add(tip, yawPoint([side * 8, 0, 5], frame.yaw));
            rod(add(grip, mul(staffAxis, 25)), add(tip, yawPoint([side * 6, 0, -4], frame.yaw)), 1.4, c.dark);
            rod(add(tip, yawPoint([side * 6, 0, -4], frame.yaw)), fork, 1.2, c.trim);
        }
        ellipsoid(tip, [4, 4, 4], c.glow, 0.8);
        for (let j = 0; j < 12; j++) {
            const orbit = a => add(tip, [Math.cos(a) * 9, Math.sin(a) * 4, Math.sin(a) * 3]);
            rod(orbit(j * Math.PI / 6), orbit((j + 1) * Math.PI / 6), 0.25, c.glow);
        }
        if (frame.sample.action === 'cast' && frame.gripWeight > 0.001) gem(add(frame.arms[1][2], [0, 0, 4]), 2.5 * frame.gripWeight, c.glow);
    }
    if (frame.sample.action === 'flask') {
        const hand = frame.arms[1][2];
        ellipsoid(add(hand, [0, 0, 2]), [2, 2, 3], c.glow, 0.3);
        rod(add(hand, [0, 0, 4]), add(hand, [0, 0, 6]), 0.8, c.trim);
    }
    faces.sort((a, b) => a.depth - b.depth);
    if (!cached) { cached = { trim }; meshes.set(frame, cached); }
    cached[detail] = faces;
    return faces;
}

const rasterized = new WeakMap();
function paintHeroRig(ctx, faces) {
    ctx.lineWidth = 0.35; ctx.lineJoin = 'round';
    for (const face of faces) {
        ctx.beginPath();
        for (let i = 0; i < face.points.length; i++) {
            const p = face.points[i];
            if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
        }
        ctx.closePath(); ctx.fillStyle = ctx.strokeStyle = face.color; ctx.fill(); ctx.stroke();
    }
}
export function bowGrip(actor) {
    const frame = actors.get(actor)?.frame;
    return frame?.id === 'ranger' ? projectHeroPoint(frame.arms[0][2]) : [0, -36];
}

export function drawHeroRig(ctx, actor, id, time, reduced, underlay = null, detail = 'balanced', trim = '') {
    const native = globalThis.pobNativeApp === true;
    const frame = heroRigFrame(actor, id, time, reduced, native ? 30 : 60);
    if (!frame) return false;
    if (native) detail = 'mobile';
    const faces = buildHeroRigMesh(frame, detail, trim);
    ctx.save();
    if (actor.invulnerable > 0) ctx.globalAlpha *= reduced ? 0.8 : 0.8 + Math.sin(frame.time * 18) * 0.12;
    underlay?.();
    if (!frame.dead) for (const foot of frame.feet) {
        const p = projectHeroPoint([foot.point[0], foot.point[1], 0]);
        ctx.fillStyle = `rgba(5,10,14,${0.22 * (1 - clamp((foot.point[2] - 3) / 10, 0, 0.8))})`;
        ctx.beginPath(); ctx.ellipse(p[0], p[1], 4.8, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    }
    const transform = native ? null : ctx.getTransform();
    const scale = native ? 1 : Math.min(2, Math.max(1, Math.ceil(Math.hypot(transform.a, transform.b))));
    let raster = rasterized.get(actor);
    if (!raster || raster.scale !== scale) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128 * scale;
        raster = { canvas, brush: canvas.getContext('2d'), scale, frame: null };
        rasterized.set(actor, raster);
    }
    if (raster.frame !== frame || raster.faces !== faces) {
        const { canvas, brush } = raster;
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        for (const face of faces) for (const p of face.points) {
            left = Math.min(left, p[0]); top = Math.min(top, p[1]);
            right = Math.max(right, p[0]); bottom = Math.max(bottom, p[1]);
        }
        left = Math.floor(left) - 2; top = Math.floor(top) - 2;
        const width = Math.ceil(right) + 2 - left, height = Math.ceil(bottom) + 2 - top;
        if (width * scale > canvas.width) canvas.width = Math.ceil(width / 32) * 32 * scale;
        if (height * scale > canvas.height) canvas.height = Math.ceil(height / 32) * 32 * scale;
        brush.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
        brush.clearRect(left, top, canvas.width / scale, canvas.height / scale);
        paintHeroRig(brush, faces);
        raster.frame = frame;
        raster.faces = faces;
        raster.bounds = [left, top, width, height];
    }
    const [x, y, width, height] = raster.bounds;
    ctx.drawImage(raster.canvas, 0, 0, width * scale, height * scale, x, y, width, height);
    ctx.restore();
    return true;
}
