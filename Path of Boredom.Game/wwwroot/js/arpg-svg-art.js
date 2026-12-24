// Shared, bounded SVG-layer cache. SVG files own their geometry, pivots and authored poses.
const cache = new Map();
function cropLayer(ctx, [x, y, w, h]) {
    const { width, height } = ctx.canvas;
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let left = width, top = height, right = -1, bottom = -1;
    for (let row = 0, i = 3; row < height; row++) {
        for (let col = 0; col < width; col++, i += 4) {
            if (!pixels[i]) continue;
            left = Math.min(left, col); right = Math.max(right, col);
            top = Math.min(top, row); bottom = row;
        }
    }
    if (right < 0) return null;
    // Keep transparent texels around the silhouette for filtered rotation and scaling.
    left = Math.max(0, left - 2); top = Math.max(0, top - 2);
    const image = document.createElement('canvas');
    image.width = Math.min(width, right + 3) - left;
    image.height = Math.min(height, bottom + 3) - top;
    image.getContext('2d').drawImage(ctx.canvas, -left, -top);
    return { image, bounds: [x + left * w / width, y + top * h / height, image.width * w / width, image.height * h / height] };
}

function rasterize(svg, width, height, scratch, viewBox) {
    return new Promise(resolve => {
        const image = new Image();
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
        const timer = setTimeout(() => finish(null), 15000);
        const finish = result => { clearTimeout(timer); image.onload = image.onerror = null; URL.revokeObjectURL(url); resolve(result); };
        image.onerror = () => finish(null);
        image.onload = () => {
            try {
                const canvas = scratch || document.createElement('canvas');
                if (!scratch) { canvas.width = width; canvas.height = height; }
                const ctx = canvas.getContext('2d', { willReadFrequently: !!scratch });
                ctx.clearRect(0, 0, width, height);
                ctx.drawImage(image, 0, 0, width, height);
                finish(scratch ? cropLayer(ctx, viewBox) : { image: canvas, bounds: viewBox });
            } catch { finish(null); }
        };
        image.src = url;
    });
}
export function loadSvgArt(url, { width = 240, configId = 'animation-config', crop = false, flashColor } = {}) {
    if (typeof Image !== 'function' || typeof DOMParser !== 'function') return Promise.resolve(null);
    if (cache.has(url)) return cache.get(url);
    const pending = (async () => {
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) return null;
            const source = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
            if (source.querySelector('parsererror')) return null;
            const svg = source.documentElement;
            const config = JSON.parse(svg.querySelector(`#${configId}`).textContent);
            const viewBox = svg.getAttribute('viewBox').split(/\s+/).map(Number);
            const height = Math.round(width * viewBox[3] / viewBox[2]);
            const scratch = crop ? document.createElement('canvas') : null;
            if (scratch) { scratch.width = width; scratch.height = height; }
            const layers = [];
            const parts = [...svg.querySelectorAll('[data-layer]')].map(layer => {
                const marker = source.createComment('layer');
                layer.replaceWith(marker);
                return { layer, marker };
            });
            for (const { layer, marker } of parts) {
                if (crop) await new Promise(resolve => setTimeout(resolve, 0));
                marker.replaceWith(layer);
                const result = await rasterize(svg, width, height, scratch, viewBox);
                layer.remove();
                if (!result) return null;
                if (flashColor) {
                    const flash = document.createElement('canvas');
                    flash.width = result.image.width; flash.height = result.image.height;
                    const fc = flash.getContext('2d');
                    fc.drawImage(result.image, 0, 0);
                    fc.globalCompositeOperation = 'source-atop';
                    fc.fillStyle = flashColor; fc.fillRect(0, 0, flash.width, flash.height);
                    result.flash = flash;
                }
                layers.push({ id: layer.getAttribute('data-layer'), pivot: layer.getAttribute('data-pivot').split(/\s+/).map(Number), ...result });
            }
            return layers.length ? { ...config, viewBox, layers } : null;
        } catch { return null; }
        finally { clearTimeout(timer); }
    })();
    cache.set(url, pending);
    return pending;
}
export function applySvgTransform(ctx, values = [], pivot = [0, 0]) {
    const [angle = 0, x = 0, y = 0, sx = 1, sy = 1] = values;
    ctx.translate(x + pivot[0], y + pivot[1]);
    ctx.rotate(angle * Math.PI / 180); ctx.scale(sx, sy);
    ctx.translate(-pivot[0], -pivot[1]);
}
export function blendSvgTransform(from = [], to = [], amount) {
    return [0, 0, 0, 1, 1].map((fallback, i) => (from[i] ?? fallback) + ((to[i] ?? fallback) - (from[i] ?? fallback)) * amount);
}
export function blendSvgPoses(from, to, amount) {
    return Object.fromEntries(Array.from(new Set([...Object.keys(from), ...Object.keys(to)]), part =>
        [part, blendSvgTransform(from[part], to[part], amount)]));
}
const displayedPoses = new WeakMap();
export function smoothSvgPose(actor, target, time, immediate = false) {
    const previous = displayedPoses.get(actor);
    // Simulation time keeps blending paused, and resets cleanly when loading a run.
    const pose = !previous || immediate || time < previous.time ? target
        : time === previous.time ? previous.pose
        : blendSvgPoses(previous.pose, target, -Math.expm1(-(time - previous.time) / 0.04));
    displayedPoses.set(actor, { time, pose });
    return pose;
}
export function drawSvgLayers(ctx, art, pose = {}, include = () => true) {
    for (const layer of art.layers) {
        if (!include(layer.id)) continue;
        ctx.save(); applySvgTransform(ctx, pose[layer.id], layer.pivot);
        ctx.drawImage(layer.image, ...layer.bounds);
        ctx.restore();
    }
}
