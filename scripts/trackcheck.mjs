// Dev tool: validates track geometry and writes SVG previews (+ tracks.html grid of all of them).
// usage: node scripts/trackcheck.mjs [outDir=shots]   -> exit code 1 if any track has a warning
import { writeFileSync, mkdirSync } from 'node:fs';
import { TRACKS } from '../src/tracks.js';
import { buildTrack } from '../src/track.js';
import { TRACK } from '../src/config.js';

const dir = process.argv[2] || 'shots';
mkdirSync(dir, { recursive: true });
let bad = 0;
const cards = [];
for (const def of TRACKS.filter((d) => !d.endless)) { // endless maps have no closed loop to check
  const tr = buildTrack(def);
  const warn = [];
  let minR = Infinity, minRi = 0;
  for (let i = 0; i < tr.n; i++) { const r = 1 / Math.abs(tr.k[i]); if (r < minR) { minR = r; minRi = i; } }
  // non-adjacent sections must not overlap their barriers (a self-crossing gives gap ~0)
  let minGap = Infinity, gapAt = null;
  const skip = Math.ceil((Math.PI * TRACK.BARRIER_DIST * 2) / tr.step) + 20;
  for (let i = 0; i < tr.n; i += 2) for (let j = i + skip; j < tr.n; j += 2) {
    if (tr.n - (j - i) < skip) continue;
    const d = Math.hypot(tr.px[i] - tr.px[j], tr.pz[i] - tr.pz[j]);
    if (d < minGap) { minGap = d; gapAt = [i, j]; }
  }
  // start line and grid must be on a straight
  let startK = 0;
  for (let i = -12; i <= 25; i++) startK = Math.max(startK, Math.abs(tr.k[(i + tr.n) % tr.n]));
  const st = def.points.stretch;
  console.log(`${def.id}: length ${tr.length.toFixed(0)} m, min radius ${minR.toFixed(1)} m @${minRi}, min gap ${minGap.toFixed(1)} m @${gapAt}${st ? `, straights x${st[0].toFixed(2)}..x${st[1].toFixed(2)} (raw gap ${def.points.gap})` : ''}`);
  if (minR < TRACK.BARRIER_DIST + 2) warn.push('radius below barrier offset');
  if (minGap < TRACK.BARRIER_DIST * 2 + 4) warn.push('sections too close');
  if (startK > TRACK.KERB_CURVATURE) warn.push('start line not on a straight');
  if (st && (st[0] < 0.4 || st[1] > 2.5)) warn.push('turtle straights stretched a lot to close the loop (shape distorted)');
  if (def.points.minStraight < 5) warn.push('a turtle straight came out shorter than 5 m');
  const [lo, hi] = def.drift ? [1200, 3600] : def.short ? [1400, 3200] : [3000, 7500];
  if (tr.length < lo || tr.length > hi) warn.push(`length out of ${lo / 1000}-${hi / 1000} km`);
  for (const w of warn) console.log('  WARN: ' + w);
  bad += warn.length;

  const xs = [...tr.px], zs = [...tr.pz];
  const x0 = Math.min(...xs) - 60, z0 = Math.min(...zs) - 60;
  const w = Math.max(...xs) - x0 + 60, h = Math.max(...zs) - z0 + 60;
  const P = (i) => `${(tr.px[i] - x0).toFixed(1)},${(tr.pz[i] - z0).toFixed(1)}`;
  let path = '';
  for (let i = 0; i < tr.n; i++) path += `${i ? 'L' : 'M'}${P(i)}`;
  const dot = (i, r, fill) => `<circle cx="${P(i).split(',')[0]}" cy="${P(i).split(',')[1]}" r="${r}" fill="${fill}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w / 2}" height="${h / 2}"><rect width="100%" height="100%" fill="#3a6"/>
<path d="${path}Z" fill="none" stroke="#ccc" stroke-width="${TRACK.BARRIER_DIST * 2}"/><path d="${path}Z" fill="none" stroke="#333" stroke-width="${TRACK.HALF_WIDTH * 2}"/>
${dot(0, 14, 'yellow')}${dot(30, 9, 'red')}${tr.checkpoints.map((c) => dot(c, 8, tr.sectors.includes(c) ? 'orange' : 'blue')).join('')}
<circle cx="${P(minRi).split(',')[0]}" cy="${P(minRi).split(',')[1]}" r="16" fill="none" stroke="magenta" stroke-width="4"/></svg>`;
  writeFileSync(`${dir}/track-${def.id}.svg`, svg);
  cards.push(`<figure><img src="track-${def.id}.svg"><figcaption>${def.id} — ${def.name.en} — ${(tr.length / 1000).toFixed(2)} km, Rmin ${minR.toFixed(0)} m, gap ${minGap.toFixed(0)} m${warn.length ? ' <b>' + warn.join('; ') + '</b>' : ''}</figcaption></figure>`);
}
writeFileSync(`${dir}/tracks.html`, `<!doctype html><style>body{margin:0;background:#222;color:#eee;font:14px sans-serif;display:grid;grid-template-columns:repeat(var(--c,2),1fr);gap:8px}
figure{margin:0}img{width:100%;height:var(--h,640px);object-fit:contain;background:#3a6}b{color:#f66}</style>${cards.join('\n')}`);
if (bad) { console.log(`${bad} warning(s)`); process.exitCode = 1; }
