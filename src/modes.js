// Game mode registry: the player picks a mode first, then a track/map inside it.
//   short / normal - time attack on closed tracks, split by real spline length (SHORT_MAX)
//   endless        - the streamed endless roads (endless.js)
//   drift          - drift scoring on the drift tracks (drift.js, tracks with `drift: true`)
//   open           - free roam in the procedural vaporwave city (openCity.js)
// Pure data + helpers (no DOM), so the menu UI (ui.js) can build mode cards and track thumbnails from it.
import { TRACKS } from './tracks.js';
import { buildTrack } from './track.js';

export const SHORT_MAX = 2900; // metres: closed race tracks shorter than this are "short"

export const MODES = [
  { id: 'short', kind: 'race', icon: 'bolt', name: { pt: 'Pistas curtas', en: 'Short tracks' }, desc: { pt: 'Sprints rápidos contra o relógio', en: 'Quick time-attack sprints' } },
  { id: 'normal', kind: 'race', icon: 'flag', name: { pt: 'Pistas normais', en: 'Full tracks' }, desc: { pt: 'Circuitos completos contra o relógio', en: 'Full-length time-attack circuits' } },
  { id: 'endless', kind: 'endless', icon: 'infinity', name: { pt: 'Estrada infinita', en: 'Endless road' }, desc: { pt: 'Estrada gerada sem fim, sem cronômetro', en: 'A never-ending generated road, no timer' } },
  { id: 'drift', kind: 'drift', icon: 'drift', name: { pt: 'Drift', en: 'Drift' }, desc: { pt: 'Derrapagens perfeitas valem pontos', en: 'Perfect drifts score points' } },
  { id: 'open', kind: 'open', icon: 'city', name: { pt: 'Cidade aberta', en: 'Open city' }, desc: { pt: 'Mundo aberto procedural, dirija livre', en: 'Procedural open world, free roam' } },
];

// open-world maps (not tracks: no spline, see openCity.js). seed null = new city every time.
export const OPEN_MAPS = [
  { id: 'opencity', open: true, seed: 20251, name: { pt: 'Neo Vice', en: 'Neo Vice' } },
  { id: 'opencityrnd', open: true, seed: null, name: { pt: 'Cidade aleatória', en: 'Random city' } },
];

// drift session options (drift.js): time limit, unlimited, or until a target score
export const DRIFT_SESSIONS = [
  { id: 't60', kind: 'time', value: 60, label: { pt: '60 s', en: '60 s' } },
  { id: 't120', kind: 'time', value: 120, label: { pt: '120 s', en: '120 s' } },
  { id: 't180', kind: 'time', value: 180, label: { pt: '180 s', en: '180 s' } },
  { id: 'free', kind: 'free', value: 0, label: { pt: 'Livre', en: 'Unlimited' } },
  { id: 's10k', kind: 'target', value: 10000, label: { pt: '10 mil pts', en: '10k pts' } },
  { id: 's25k', kind: 'target', value: 25000, label: { pt: '25 mil pts', en: '25k pts' } },
  { id: 's50k', kind: 'target', value: 50000, label: { pt: '50 mil pts', en: '50k pts' } },
];

const lengths = new Map();
export function trackLength(def) {
  if (def.endless || def.open) return Infinity;
  if (!lengths.has(def.id)) lengths.set(def.id, buildTrack(def).length);
  return lengths.get(def.id);
}

const lists = new Map();
export function tracksOf(modeId) {
  if (lists.has(modeId)) return lists.get(modeId);
  let out;
  if (modeId === 'open') out = OPEN_MAPS;
  else if (modeId === 'endless') out = TRACKS.filter((d) => d.endless);
  else if (modeId === 'drift') out = TRACKS.filter((d) => d.drift);
  else {
    const race = TRACKS.filter((d) => !d.endless && !d.drift);
    out = race.filter((d) => (trackLength(d) < SHORT_MAX) === (modeId === 'short'));
  }
  lists.set(modeId, out);
  return out;
}

export const findMap = (id) => TRACKS.find((d) => d.id === id) || OPEN_MAPS.find((d) => d.id === id) || null;
export const modeById = (id) => MODES.find((m) => m.id === id) || MODES[1];
export function modeOfTrack(trackId) {
  for (const m of MODES) if (tracksOf(m.id).some((d) => d.id === trackId)) return m.id;
  return 'normal';
}

// Thumbnail outline: points normalized into 0..1 (aspect kept, centered; x right, y down = +z world mirrored like the minimap).
// null for endless / open maps (no closed spline: use an icon/illustration).
const outlines = new Map();
export function trackOutline(trackId, n = 96) {
  const def = findMap(trackId);
  if (!def || def.endless || def.open) return null;
  const key = trackId + ':' + n;
  if (outlines.has(key)) return outlines.get(key);
  const tr = buildTrack(def);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < tr.n; i++) { x0 = Math.min(x0, tr.px[i]); x1 = Math.max(x1, tr.px[i]); z0 = Math.min(z0, tr.pz[i]); z1 = Math.max(z1, tr.pz[i]); }
  const S = Math.max(x1 - x0, z1 - z0) || 1, ox = (S - (x1 - x0)) / 2, oz = (S - (z1 - z0)) / 2;
  const pts = [];
  for (let k = 0; k < n; k++) {
    const i = Math.floor((k * tr.n) / n);
    pts.push([+(1 - (tr.px[i] - x0 + ox) / S).toFixed(4), +(1 - (tr.pz[i] - z0 + oz) / S).toFixed(4)]); // screen right = -x, up = +z (minimap convention)
  }
  const out = { pts, length: tr.length };
  outlines.set(key, out);
  return out;
}
