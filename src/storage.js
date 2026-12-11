import { STORAGE_PREFIX } from './config.js';

function read(key, fallback) {
  try { const v = localStorage.getItem(STORAGE_PREFIX + key); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value)); return true; }
  catch { return false; } // quota / private mode: game keeps working without persistence
}

const DEFAULTS = {
  lang: 'pt',
  quality: 'medium', ghost: false, gyro: false, gyroInvert: false, gyroSens: 'medium', steerCtl: 'buttons', touchSize: 'm', touchTheme: 'classic', muted: false,
  car: 'falcao', track: 'eifel', trail: 'none', colors: {}, tod: 'afternoon',
};

export const settings = { ...DEFAULTS, ...read('settings', {}) };
export const saveSettings = () => write('settings', settings);

// best = { time, sectors:[3], splits:[...] }
export const loadBest = (track, car) => read(`best.${track}.${car}`, null);
export const saveBest = (track, car, best) => write(`best.${track}.${car}`, best);
export const loadGhost = (track, car) => read(`ghost.${track}.${car}`, null);
export const saveGhost = (track, car, frames) => write(`ghost.${track}.${car}`, frames);
