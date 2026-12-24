import { loadSvgArt } from './arpg-svg-art.js';

const sprites = new Map([
    'lancer', 'sentinel', 'spitter', 'reaver', 'summoner', 'cantor',
    'artillerist', 'duelist', 'bomber', 'hexer', 'husk', 'brute', 'wisp', 'runner'
].map(kind => [kind, {
    url: new URL(`../images/sprites/enemies/${kind}/${kind}.svg`, import.meta.url).href
}]));

export function loadMobSvg(kind) {
    const sprite = sprites.get(kind);
    if (!sprite) return Promise.resolve(null);
    return sprite.pending ??= loadSvgArt(sprite.url, { width: 160, crop: true, flashColor: '#fff1c499' }).then(art => {
        sprite.art = art;
        return art;
    });
}

const ease = t => t * t * (3 - 2 * t);

export function drawMobSvg(ctx, actor, facing, stride, strike, time, reduced) {
    const sprite = sprites.get(actor.kind);
    if (!sprite) return false;
    if (!sprite.art) {
        if (!sprite.pending) void loadMobSvg(actor.kind);
        return false;
    }
    const { layers, scale, anchor } = sprite.art;
    const reaver = actor.kind === 'reaver', spitter = actor.kind === 'spitter';
    const runner = actor.kind === 'runner', wisp = actor.kind === 'wisp';
    const charger = reaver || actor.kind === 'lancer';
    const charging = charger && actor.charging > 0;
    const winding = charger && actor.winding > 0;
    const heading = (winding || charging) && (actor.chargeX || actor.chargeY) ? Math.atan2(actor.chargeY, actor.chargeX) : facing;
    const mirror = !reaver && !runner && !wisp && Math.cos(heading) > 0 ? -1 : 1;
    const breath = reduced ? 0 : Math.sin(time * 3 + (actor.stridePhase || 0));
    const aim = charging ? 1 : winding ? ease(1 - Math.min(1, actor.winding / (reaver ? 0.9 : 1.1))) : 0;
    const windupDuration = actor.kind === 'artillerist' ? 1.1 : actor.kind === 'brute' ? 0.8 : actor.kind === 'duelist' ? 0.65 : 0.55;
    const ready = actor.attackWindup > 0 ? ease(1 - Math.min(1, actor.attackWindup / windupDuration)) : 0;
    const release = actor.swing > 0 ? 1 - Math.min(1, actor.swing / 0.3) : 1;
    const cast = reduced ? 0 : actor.swing > 0 ? 1 - ease(release) : ready;
    const impact = !reduced && actor.swing > 0 ? Math.sin(Math.PI * release) : 0;
    const burn = actor.kind === 'bomber' && actor.winding > 0 ? 1 - Math.min(1, actor.winding / 1.1) : 0;
    const launch = reaver && charging && !reduced ? ease(Math.max(0, Math.min(1, (0.45 - actor.charging) / 0.1))) : 0;
    const brace = reaver && !reduced ? aim * (1 - launch) : 0;
    const lunge = launch * ease(Math.min(1, (actor.charging || 0) / 0.12));
    if (reduced) stride = strike = 0;
    ctx.save();
    if (reaver) {
        ctx.rotate(heading - Math.PI / 2);
        const compression = 0.13 * brace - 0.12 * lunge;
        ctx.scale(1 + compression, 1 - compression);
    } else if (runner) {
        ctx.rotate(heading - Math.PI / 2);
        const stretch = 0.04 * stride * stride - 0.09 * cast + 0.12 * impact;
        ctx.scale(1 - stretch * 0.5, 1 + stretch);
    } else if (wisp) {
        ctx.translate(0, 1.6 * breath - 2 * cast + impact);
    }
    ctx.scale(scale * mirror, scale);
    ctx.translate(-anchor[0], -anchor[1]);
    for (const layer of layers) {
        const [x, y] = layer.pivot;
        ctx.save();
        ctx.translate(x, y);
        switch (layer.id) {
            case 'haloBack': case 'haloFront': {
                const radius = 1 - 0.21 * cast + 0.28 * impact;
                ctx.rotate(-0.14 + 0.1 * breath + 0.25 * cast);
                ctx.scale(radius, radius + 0.12 * breath);
                break;
            }
            case 'sleeveL': case 'sleeveR':
                ctx.rotate((layer.id === 'sleeveL' ? 1 : -1) * (0.05 * breath + 0.51 * cast + 0.32 * impact));
                break;
            case 'mist': ctx.rotate(0.1 * breath + 0.09 * stride); break;
            case 'tail': ctx.rotate(0.27 * stride + 0.08 * breath - 0.14 * cast); break;
            case 'foreL': case 'foreR': case 'hindL': case 'hindR': {
                const front = layer.id === 'foreL' || layer.id === 'foreR';
                const step = layer.id === 'foreL' || layer.id === 'hindR' ? stride : -stride;
                ctx.translate(0, step * 15 + (front ? 1 : -1) * (12 * impact - 6 * cast));
                ctx.rotate((layer.id === 'foreL' || layer.id === 'hindL' ? 1 : -1) * (0.16 * step + 0.13 * cast));
                break;
            }
            case 'snout':
                ctx.translate(0, 2 * breath - 11 * cast + 15 * impact);
                ctx.rotate(0.045 * stride);
                break;
            case 'left': case 'right': {
                const step = layer.id === 'left' ? stride : -stride;
                ctx.translate(0, Math.min(0, step) * 9);
                ctx.rotate(step * (spitter ? 0.14 : 0.22));
                break;
            }
            case 'cape': ctx.rotate(0.04 * breath + 0.09 * stride - 0.24 * aim); break;
            case 'armor': ctx.translate(0, 1.6 * breath - 3 * strike); break;
            case 'shield': ctx.rotate(-0.16 * (ready + aim) + 0.2 * strike); break;
            case 'halberd': {
                const chop = release < 0.42 ? 0.48 - 1.66 * ease(release / 0.42) : -1.18 * (1 - ease((release - 0.42) / 0.58));
                ctx.rotate(reduced ? 0 : 0.05 * stride + (actor.swing > 0 ? chop : 0.48 * ready));
                break;
            }
            case 'lance': {
                // The tip is 44 units left and 118 below the grip in the authored pose.
                const angle = Math.PI - Math.asin(Math.sin(heading)) - Math.atan2(118, -44);
                ctx.rotate(aim * angle + (1 - aim) * 0.05 * stride);
                break;
            }
            case 'eyes': ctx.rotate(0.045 * breath); ctx.translate(0, -5 * ready); break;
            case 'jaw': ctx.translate(0, 1.8 * breath + 19 * ready + 9 * strike); break;
            case 'tuskL': case 'tuskR': {
                const spread = 0.32 * brace - 0.16 * lunge;
                ctx.rotate((layer.id === 'tuskL' ? 1 : -1) * (spread + 0.04 * breath));
                break;
            }
            case 'mask': ctx.translate(0, breath * 2 + 8 * lunge); break;
            case 'staff': ctx.rotate(0.04 * stride + 0.24 * cast); break;
            case 'spell': ctx.rotate(-0.83 * cast + 0.06 * breath); break;
            case 'palmL': case 'palmR':
                ctx.rotate((layer.id === 'palmL' ? 1 : -1) * (0.64 * cast + 0.07 * breath));
                break;
            case 'vestment': ctx.rotate(0.045 * breath + 0.05 * stride); break;
            case 'hood': ctx.translate(0, 2 * breath - 5 * cast); break;
            case 'orbs': {
                const spread = 1 - 0.2 * cast + 0.18 * impact;
                ctx.rotate(0.13 * breath + 0.3 * cast);
                ctx.scale(spread, spread);
                break;
            }
            case 'rags': ctx.rotate(0.05 * stride + 0.025 * breath); break;
            case 'skull': ctx.translate(0, 2 * breath - 4 * cast + 8 * impact); break;
            case 'clawL': case 'clawR': {
                const side = layer.id === 'clawL' ? 1 : -1;
                ctx.rotate(side * (0.18 * stride + 0.38 * cast - (side > 0 ? 0.96 : 0.64) * impact));
                break;
            }
            case 'fistL': case 'fistR': {
                const side = layer.id === 'fistL' ? 1 : -1;
                ctx.rotate(side * (0.11 * stride + 0.62 * cast - 0.73 * impact));
                break;
            }
            case 'breastplate': case 'helm':
                ctx.translate(0, (layer.id === 'helm' ? 3 : 1.5) * breath - 6 * cast + 10 * impact);
                break;
            case 'wheels': ctx.translate(0, 2 * stride); break;
            case 'banner': ctx.rotate(0.09 * stride + 0.035 * breath); break;
            case 'mortar': case 'muzzle': {
                const recoil = reduced ? 0 : Math.sin(Math.PI * Math.sqrt(release));
                ctx.translate(0, 18 * recoil - 7 * cast);
                if (layer.id === 'muzzle') {
                    const glow = 0.7 + 0.65 * (reduced ? ready : cast) + 0.05 * breath;
                    ctx.scale(glow, glow);
                }
                break;
            }
            case 'bladeL': case 'bladeR': {
                const left = layer.id === 'bladeL';
                const t = Math.max(0, Math.min(1, (release - (left ? 0 : 0.14)) / 0.86));
                const sweep = t < 0.44 ? 0.76 - 2.02 * ease(t / 0.44) : -1.26 * (1 - ease((t - 0.44) / 0.56));
                const angle = actor.swing > 0 ? sweep : 0.76 * ready;
                ctx.rotate((left ? 1 : -1) * (reduced ? 0 : angle) + 0.07 * stride);
                break;
            }
            case 'goblin': ctx.translate(0, 1.8 * breath); break;
            case 'fuse': ctx.translate(0, 1.8 * breath); ctx.scale(1 - burn, 1 - burn); break;
            case 'spark': {
                // Follow the fuse tip as it burns from (117, 16) to the cap at (101, 46).
                ctx.translate(-16 * burn, 30 * burn + 1.8 * breath);
                const size = 0.85 + burn + (reduced ? 0 : 0.12 * Math.sin(time * 18));
                ctx.scale(size, size);
                break;
            }
        }
        ctx.translate(-x, -y);
        ctx.drawImage(actor.flash > 0 ? layer.flash : layer.image, ...layer.bounds);
        ctx.restore();
    }
    ctx.restore();
    return true;
}
