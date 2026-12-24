import { WIDTH, HEIGHT } from './arpg-arena-geometry.js';

export const VIEW_WIDTH = 1100;
export const VIEW_HEIGHT = 650;

export function arenaCamera(player, top, reduced, shake = 0) {
    const dx = player.x / (WIDTH / 2) - 1, dy = player.y / (HEIGHT / 2) - 1;
    const distance = Math.min(1, Math.hypot(dx, dy));
    const zoom = reduced ? 0.83 : 1 - 0.21 * distance * distance * (3 - 2 * distance);
    const x = Math.min(32, Math.max(VIEW_WIDTH - WIDTH * zoom - 32, VIEW_WIDTH / 2 - player.x * zoom));
    // Allow headroom above the north wall for tall sprites and their health bars.
    const y = Math.min(top + 50, Math.max(VIEW_HEIGHT - HEIGHT * zoom - 40, (top + VIEW_HEIGHT) / 2 - player.y * zoom));
    if (!reduced && shake > 0) {
        const amount = Math.min(9, shake * 42);
        return { x: x + Math.sin(shake * 52) * amount, y: y + Math.cos(shake * 42) * amount * 0.75, zoom, top };
    }
    return { x, y, zoom, top };
}

export function worldPoint(point, camera) {
    return { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom };
}
