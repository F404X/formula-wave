// The endless free-roam maps (no laps, no finish line): entry point used by main.js.
import { buildEndless, createEndlessTimer } from './endless.js';
import { forest } from './endlessForest.js';
import { city } from './endlessCity.js';

const THEMES = { forest, city };
export { createEndlessTimer };
// -> { track, world: { scene, sun, dispose }, decor }  (opts: { car, seed })
export const buildEndlessMap = (def, opts) => buildEndless(def, THEMES[def.kind], opts);
export const endlessTod = (def) => THEMES[def.kind].tod;
