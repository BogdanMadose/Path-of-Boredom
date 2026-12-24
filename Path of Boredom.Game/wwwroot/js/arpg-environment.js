// Image-backed arena art. Ground is baked once; flame frames are selected from simulation time.
import { loadSvgArt, blendSvgPoses, drawSvgLayers } from './arpg-svg-art.js';
export const FLAME_FPS = 60;
export const GROUND_TILE_SIZE = 256;
export const GROUND_IMAGES = {
    hollow: 'ashen_hollow/ground/Ashen_Hollow_ground-generate_image.png',
    marsh: 'drowned_wilds/ground/Drowned_Wilds_ground-generate_image.png',
    citadel: 'cinder_citadel/ground/Cinder_Citadel_ground-generate_image.png',
    glacier: 'glass_expanse/ground/Glass_Expanse_ground-generate_image.png',
    archive: 'storm_archive/ground/Storm_Archive_ground-generate_image.png',
    rift: 'starless_gate/ground/Starless_Gate_ground-generate_image.png'
};
export const FLAME_FRAME_COUNT = 40;
export const FLAME_SVG_IMAGE = 'brazier-flame.svg';
export const BRAZIER_IMAGE = 'Corner_brazier-step_1.png';
let pendingArt;

export const environmentImageUrl = file => new URL(`../images/environment/${file}`, import.meta.url).href;
export const flameFrameIndex = (time, reduced = false) => reduced ? 0
    : Math.floor(Math.max(0, Number.isFinite(time) ? time : 0) * FLAME_FPS) % FLAME_FRAME_COUNT;
export const brazierPositions = (width, height) => [[74, 75], [width - 74, 75], [74, height - 75], [width - 74, height - 75]];

// Only key the edge-connected black matte, preserving dark detail enclosed by the subject.
export function removeBlackMatte(pixels, width, height) {
    const count = width * height, visited = new Uint8Array(count), queue = new Uint32Array(count);
    let head = 0, tail = 0;
    const visit = index => {
        if (visited[index]) return;
        visited[index] = 1;
        const offset = index * 4;
        if (Math.max(pixels[offset], pixels[offset + 1], pixels[offset + 2]) <= 40) queue[tail++] = index;
    };
    for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
    for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
    while (head < tail) {
        const index = queue[head++], x = index % width, offset = index * 4;
        const value = Math.max(pixels[offset], pixels[offset + 1], pixels[offset + 2]);
        pixels[offset + 3] = Math.round(pixels[offset + 3] * Math.max(0, (value - 8) / 32));
        if (x > 0) visit(index - 1);
        if (x + 1 < width) visit(index + 1);
        if (index >= width) visit(index - width);
        if (index + width < count) visit(index + width);
    }
}

function loadImage(file, size, matte = false) {
    return new Promise(resolve => {
        const image = new Image();
        const timer = setTimeout(() => finish(null), 15000);
        const finish = result => {
            clearTimeout(timer);
            image.onload = image.onerror = null;
            resolve(result);
        };
        image.onerror = () => finish(null);
        image.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = size;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(image, 0, 0, size, size);
                if (matte) {
                    const data = ctx.getImageData(0, 0, size, size);
                    removeBlackMatte(data.data, size, size);
                    ctx.putImageData(data, 0, 0);
                }
                finish(canvas);
            } catch { finish(null); }
        };
        image.src = environmentImageUrl(file);
    });
}

function bakeFlames(art) {
    if (!art || art.fps !== FLAME_FPS || !Array.isArray(art.frames) || art.frames.length < 2) return { flames: Array(FLAME_FRAME_COUNT).fill(null), glow: null };
    const flames = Array.from({ length: FLAME_FRAME_COUNT }, (_, index) => {
        const phase = index * art.frames.length / FLAME_FRAME_COUNT, key = Math.floor(phase), t = phase - key;
        const pose = blendSvgPoses(art.frames[key], art.frames[(key + 1) % art.frames.length], t * t * (3 - 2 * t));
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 192;
        const ctx = canvas.getContext('2d');
        ctx.scale(192 / art.viewBox[2], 192 / art.viewBox[3]);
        drawSvgLayers(ctx, art, pose, part => part !== 'glow');
        return canvas;
    });
    return { flames, glow: art.layers.find(layer => layer.id === 'glow')?.image || null };
}

export function loadEnvironmentArt() {
    return pendingArt ??= (async () => {
        const groundEntries = Object.entries(GROUND_IMAGES);
        const images = await Promise.all([
            ...groundEntries.map(([, file]) => loadImage(file, GROUND_TILE_SIZE)),
            loadImage(BRAZIER_IMAGE, 192),
            loadSvgArt(environmentImageUrl(FLAME_SVG_IMAGE)).then(bakeFlames)
        ]);
        return {
            ground: Object.fromEntries(groundEntries.map(([id], i) => [id, images[i]])),
            flames: images[images.length - 1].flames,
            glow: images[images.length - 1].glow,
            brazier: images[groundEntries.length]
        };
    })();
}

export function paintTiledGround(ctx, art, mapId, width, height) {
    const tile = art?.ground?.[mapId];
    if (!tile) return false;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    for (let y = 0; y < height; y += GROUND_TILE_SIZE) {
        for (let x = 0; x < width; x += GROUND_TILE_SIZE) ctx.drawImage(tile, x, y, GROUND_TILE_SIZE, GROUND_TILE_SIZE);
    }
    // Keep bright source tiles below the contrast of characters and combat warnings.
    ctx.fillStyle = '#08101833'; ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return true;
}

export function drawArenaBraziers(ctx, art, time, reduced, width, height) {
    const flame = art?.flames?.[flameFrameIndex(time, reduced)] || art?.flames?.find(Boolean);
    ctx.save();
    for (const [x, y] of brazierPositions(width, height)) {
        if (art?.brazier) {
            ctx.drawImage(art.brazier, x - 32, y - 32, 64, 64);
        } else {
            ctx.fillStyle = '#0c1215'; ctx.fillRect(x - 13, y - 8, 26, 33);
            ctx.fillStyle = '#5b5545'; ctx.fillRect(x - 17, y - 12, 34, 11);
        }
        if (art?.glow) {
            ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.65;
            ctx.drawImage(art.glow, x - 60, y - 65, 120, 120);
            ctx.restore();
        }
        if (flame) {
            // All frames share the original square canvas: no per-frame crop/pivot jitter.
            ctx.drawImage(flame, x - 36, y - (art?.brazier ? 71 : 65), 72, 72);
        } else {
            const flicker = reduced ? 0 : Math.sin(time * 8 + x) * 1.5;
            const glow = ctx.createRadialGradient(x, y - 17, 0, x, y - 17, 34.5 + flicker * 2);
            glow.addColorStop(0, '#ffae5066'); glow.addColorStop(1, '#ffae5000');
            ctx.fillStyle = glow; ctx.fillRect(x - 42, y - 59, 84, 84);
            ctx.fillStyle = '#e5a14f'; ctx.beginPath(); ctx.arc(x, y - 17, 5.25 + flicker, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ffe1a0'; ctx.beginPath(); ctx.arc(x, y - 19, 2.25, 0, Math.PI * 2); ctx.fill();
        }
    }
    ctx.restore();
}
