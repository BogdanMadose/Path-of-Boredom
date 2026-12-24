import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startRun, startEndlessRun, step } from '../../Path of Boredom.Game/wwwroot/js/arpg-engine.js';
import { SLOTTABLE_SKILLS } from '../../Path of Boredom.Game/wwwroot/js/arpg-skills.js';
import { captureSnapshot, restoreSnapshot } from '../../Path of Boredom.Game/wwwroot/js/arpg-save.js';
import { resetToReleaseRankings } from '../../Path of Boredom.Game/wwwroot/js/arpg-ranking.js';

{
    const state = startRun(() => 0.5, 'hard', 'knight', true);
    step(state, {}, 0.05);
    Object.assign(state.player, { x: 1498, y: 868 });
    const length = Math.hypot(1456, 826);
    Object.assign(state.enemies[0], { kind: 'lancer', x: 42, y: 42, attackX: 1498, attackY: 868,
        charging: length / 1200, chargeX: 1456 / length, chargeY: 826 / length });
    const restored = restoreSnapshot(captureSnapshot(state));
    assert.equal(restored.player.x, 1498);
    assert.equal(restored.enemies[0].charging, length / 1200);
}

const fixtures = [];
for (const hero of ['knight', 'ranger', 'warden', 'sorcerer']) {
    for (const starter of SLOTTABLE_SKILLS) {
        for (const endless of [false, true]) {
            for (const wave of endless ? [35, 40] : [5, 10, 15, 20, 25, 30]) {
                const state = (endless ? startEndlessRun : startRun)(() => 0.5, 'hard', hero);
                resetToReleaseRankings(state);
                state.player.level = 20;
                state.loadout = { manual: 'none', auto: [starter, ...SLOTTABLE_SKILLS.filter(key => key !== starter).slice(0, 2), 'none'] };
                state.wave = wave;
                state.enemies = [];
                state.resumeDelay = 0;
                state.travelPending = 0;
                state.status = 'playing';
                step(state, {}, 0.05);
                assert.equal(state.status, !endless && wave === 30 ? 'won' : 'camp');
                const snapshot = captureSnapshot(state);
                assert.equal(snapshot.version, 20);
                const restored = restoreSnapshot(snapshot);
                assert.equal(restored.status, state.status);
                assert.deepEqual(restored.loadout, state.loadout);
                assert.equal(restored.heroClass, hero);
                assert.equal(restored.wave, wave);
                fixtures.push(snapshot);
            }
        }
    }
}
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(fixtures));
console.log(`PASS: ${fixtures.length} campaign/endless checkpoints capture and restore across all classes and starter skills`);
