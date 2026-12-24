import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blendSvgPoses, smoothSvgPose } from '../../Path of Boredom.Game/wwwroot/js/arpg-svg-art.js';
import { HERO_SVG_URLS, heroSvgFrame, heroSvgPose } from '../../Path of Boredom.Game/wwwroot/js/arpg-hero-svg.js';

const neutral = { root: [0, 0, 0], weapon: [0, 0, 0] };
const raised = { root: [12, 0, -6], weapon: [90, 12, -30] };
const actor = { health: 100 }, snapshot = JSON.stringify(actor);
assert.strictEqual(smoothSvgPose(actor, neutral, 0), neutral);
const first = smoothSvgPose(actor, raised, 1 / 60);
assert.ok(first.weapon[0] > 0 && first.weapon[0] < 35, 'an interrupted action must blend instead of snapping');
assert.ok(first.root[0] > 0 && first.root[0] < 12, 'body lean must blend along with limbs');
assert.strictEqual(smoothSvgPose(actor, raised, 1 / 60), first, 'pausing must freeze the displayed pose');
let settled;
for (let frame = 2; frame <= 15; frame++) settled = smoothSvgPose(actor, raised, frame / 60);
assert.ok(Math.abs(settled.weapon[0] - 90) < 0.2, 'blending must remain responsive');
const released = smoothSvgPose(actor, {}, 16 / 60);
assert.ok(released.weapon[0] > 0 && released.weapon[0] < settled.weapon[0], 'absent parts ease back to neutral');
assert.equal(JSON.stringify(actor), snapshot, 'presentation state must never enter actor/save data');
assert.strictEqual(smoothSvgPose(actor, neutral, 0), neutral, 'rewinding simulation time resets stale poses');
assert.strictEqual(smoothSvgPose(actor, raised, 0, true), raised, 'reduced motion and defeat apply immediately, even while paused');
assert.deepEqual(blendSvgPoses({}, { root: [10, 4, -2, 0.8, 1.2] }, 0.5).root, [5, 2, -1, 0.9, 1.1]);

const sampleRate = fps => {
    const subject = {};
    smoothSvgPose(subject, neutral, 0);
    let pose;
    for (let frame = 1; frame <= fps / 5; frame++) pose = smoothSvgPose(subject, raised, frame / fps);
    return pose;
};
const reference = sampleRate(60);
for (const fps of [30, 120]) {
    const actual = sampleRate(fps);
    for (const part of Object.keys(reference)) for (let i = 0; i < 5; i++) {
        assert.ok(Math.abs(actual[part][i] - reference[part][i]) < 1e-9, 'blending must be independent of display refresh rate');
    }
}
for (const [id, url] of Object.entries(HERO_SVG_URLS)) {
    const source = fs.readFileSync(new URL(url), 'utf8');
    const art = JSON.parse(source.match(/<metadata id="animation-config">([\s\S]*?)<\/metadata>/)[1]);
    for (const action of ['attack', 'cast', 'dodge', 'hurt', 'flask']) {
        for (const boundary of [0.25, 0.6]) {
            const before = heroSvgPose(art, { action, progress: boundary - 1e-6, time: 1 });
            const after = heroSvgPose(art, { action, progress: boundary + 1e-6, time: 1 });
            const delta = blendSvgPoses(before, after, 0);
            for (const part of Object.keys(delta)) for (let i = 0; i < 5; i++) {
                const end = blendSvgPoses(before, after, 1)[part][i];
                assert.ok(Math.abs(delta[part][i] - end) < 0.001, `${id}/${action}: continuous action phase boundaries`);
            }
        }
    }
    const subject = { health: 100, vx: 30 };
    const samples = new Set();
    for (let frame = 0; frame < 60; frame++) samples.add(heroSvgFrame(subject, (frame + 0.001) / 60));
    assert.equal(samples.size, 60, `${id}: sixty animation samples per second`);
}
console.log('PASS: smooth pose transitions, responsive settling, continuous action phases, 60 FPS, refresh-rate independence, pause/reset/reduced-motion handling and unchanged actors');
