// Track data: arc-length samples of the centerline + fast nearest-sample lookup.
// Pure data (no rendering) so the headless lap simulator can use it.
import { CatmullRomCurve3, Vector3 } from 'three';
import { TRACK } from './config.js';

export function buildTrack(def) {
  const pts = def.points.map(([x, z]) => new Vector3(x * def.scale, 0, z * def.scale));
  const curve = new CatmullRomCurve3(pts, true, 'centripetal');
  const length = curve.getLength();
  const n = Math.round(length / TRACK.SAMPLE_SPACING);
  const spaced = curve.getSpacedPoints(n); // n+1 points, last == first
  const px = new Float32Array(n), pz = new Float32Array(n);
  const tx = new Float32Array(n), tz = new Float32Array(n);
  const k = new Float32Array(n);
  for (let i = 0; i < n; i++) { px[i] = spaced[i].x; pz[i] = spaced[i].z; }
  const step = length / n;
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    let dx = px[b] - px[a], dz = pz[b] - pz[a];
    const l = Math.hypot(dx, dz);
    tx[i] = dx / l; tz[i] = dz / l;
  }
  // signed curvature (+ = turning left, i.e. heading angle increasing)
  for (let i = 0; i < n; i++) {
    const b = (i + 1) % n;
    const h0 = Math.atan2(tx[i], tz[i]), h1 = Math.atan2(tx[b], tz[b]);
    let dh = h1 - h0;
    if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
    k[i] = dh / step;
  }
  const ks = new Float32Array(n); // smoothed
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -3; j <= 3; j++) s += k[(i + j + n) % n];
    ks[i] = s / 7;
  }

  const cps = [];
  for (let c = 1; c <= TRACK.CHECKPOINTS; c++) cps.push(Math.floor((c * n) / (TRACK.CHECKPOINTS + 1)));
  const sectors = [Math.floor(n / 3), Math.floor((2 * n) / 3)];
  // sector boundaries are also checkpoints
  for (const s of sectors) if (!cps.includes(s)) cps.push(s);
  cps.sort((a, b) => a - b);

  const track = { def, n, length, step, px, pz, tx, tz, k: ks, checkpoints: cps, sectors };
  track.locate = (x, z, hint, out) => locate(track, x, z, hint, out);
  return track;
}

// Finds the nearest centerline point near `hint`. Writes into out:
// idx (segment start), t (0..1), d (signed lateral offset, + = right), dist, global (did a full scan)
export function locate(tr, x, z, hint, out) {
  const { n, px, pz } = tr;
  let best = -1, bd = Infinity;
  const W = TRACK.SEARCH_WINDOW;
  if (hint >= 0) {
    for (let o = -W; o <= W; o++) {
      const i = (hint + o + n) % n;
      const dx = x - px[i], dz = z - pz[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
  }
  const lim = TRACK.BARRIER_DIST + 12;
  out.global = false;
  if (best < 0 || bd > lim * lim) {
    out.global = true;
    for (let i = 0; i < n; i++) {
      const dx = x - px[i], dz = z - pz[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
  }
  // project on segment best->next or prev->best
  let i0 = best, i1 = (best + 1) % n;
  let t = projT(px, pz, i0, i1, x, z);
  if (t < 0) { i1 = best; i0 = (best - 1 + n) % n; t = projT(px, pz, i0, i1, x, z); }
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = px[i0] + (px[i1] - px[i0]) * t, cz = pz[i0] + (pz[i1] - pz[i0]) * t;
  // lateral axis: right = (-tz, tx)
  const tX = tr.tx[i0] + (tr.tx[i1] - tr.tx[i0]) * t, tZ = tr.tz[i0] + (tr.tz[i1] - tr.tz[i0]) * t;
  const tl = Math.hypot(tX, tZ);
  out.idx = i0; out.t = t;
  out.nx = -tZ / tl; out.nz = tX / tl;
  out.d = (x - cx) * out.nx + (z - cz) * out.nz;
  out.dist = Math.abs(out.d);
  return out;
}

function projT(px, pz, a, b, x, z) {
  const sx = px[b] - px[a], sz = pz[b] - pz[a];
  return ((x - px[a]) * sx + (z - pz[a]) * sz) / (sx * sx + sz * sz);
}

// Deterministic RNG for scenery placement.
export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Minimum distance from (x,z) to the centerline (coarse, for scenery placement).
export function distToTrack(tr, x, z) {
  let bd = Infinity;
  for (let i = 0; i < tr.n; i += 2) {
    const dx = x - tr.px[i], dz = z - tr.pz[i];
    const d2 = dx * dx + dz * dz;
    if (d2 < bd) bd = d2;
  }
  return Math.sqrt(bd);
}
