import { mapIndexForWave } from './arpg-campaign.js';

export const BOSS_PROFILES = [
    { id: "hollow", title: "The oath that outlived its king", radius: 135, fan: [-0.6, -0.3, 0, 0.3, 0.6], rays: 8, speed: 175, recovery: 0.75, interval: 3.2, warning: "BELLFALL — LEAVE THE CIRCLE", lore: "Once the king's shield, the Hollow Warden still guards an empty throne. Every toll of the bell is an order he can no longer refuse. Break his armor, and listen for the name he has forgotten." },
    { id: "marsh", title: "Keeper of the drowned names", radius: 165, fan: [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75], rays: 10, speed: 130, recovery: 0.9, interval: 3.5, warning: "DROWNED TIDE — REACH DRY GROUND", lore: "The Mire Sovereign wears reeds where a crown should be. The drowned gave it their names so they would not vanish. Beneath its slow, widening tides, those names still call for shore." },
    { id: "citadel", title: "The smith of daylight's cage", radius: 120, fan: [-0.4, -0.2, 0, 0.2, 0.4], rays: 8, speed: 230, recovery: 0.7, interval: 2.7, warning: "FURNACE STRIKE — CLEAR THE FORGE", lore: "The Cinder Tyrant forged the six cages that held the dawn. He mistook obedience for devotion, until his furnace consumed the hands that fed it. His hammer still strikes for a king who will never return." },
    { id: "glacier", title: "A reflection that learned to rule", radius: 145, fan: [-0.9, -0.45, 0, 0.45, 0.9], rays: 6, speed: 165, recovery: 0.85, interval: 3.1, warning: "GLASS SHATTER — LEAVE THE FRACTURE", lore: "The Glass Regent remembers every face frozen in the Expanse. It borrowed those faces until none remained its own. Between its shards, your reflection waits with a warning it cannot speak." },
    { id: "archive", title: "Author of the final page", radius: 110, fan: [-0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8], rays: 12, speed: 155, recovery: 0.8, interval: 3.3, warning: "ERASURE — LEAVE THE SEAL", lore: "The Nameless Archivist erased its own name to keep the prisoner's secret. Now it writes futures in lightning and burns every page that promises escape. Your sister left one sentence it could not destroy." },
    { id: "rift", title: "The hunger beyond the bell", radius: 180, fan: [-0.7, -0.35, 0, 0.35, 0.7], rays: 14, speed: 145, recovery: 1, interval: 3.6, warning: "UNMAKING — ESCAPE THE VOID", lore: "The Unmaking is not a king or a god. It is the space left when a promise is broken. The bell kept it outside the world; carrying the six dawns, you must teach that darkness to end." }
];
export const bossProfile = wave => BOSS_PROFILES[mapIndexForWave(wave)];

const phaseProtection = new WeakMap();
const PHASE_PROTECTION = 2;

export function observeBossRecovery(enemy, time) {
    if (!phaseProtection.has(enemy)) {
        phaseProtection.set(enemy, time + (enemy.combat.rest || 0) + PHASE_PROTECTION);
    }
}

export function beginBossRecovery(enemy, time, duration, phaseChange = false) {
    if (phaseChange && (enemy.combat.rest > 0 || time < (phaseProtection.get(enemy) ?? 0))) return false;
    enemy.combat.rest = duration;
    phaseProtection.set(enemy, time + duration + PHASE_PROTECTION);
    return true;
}

