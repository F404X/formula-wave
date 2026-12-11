// Open-world mode: a seeded procedural vaporwave city to drive around freely (no timer, no laps).
//
// Layout: a jittered grid of avenues (every 3rd line, wider) and streets. Some interior street segments are removed
// (T-junctions, bigger blocks; the network stays connected), two diagonal boulevards leave one central crossing in a
// Y fork and cut across the grid (bifurcations / 5-6-way junctions), a few 4-way crossings become roundabouts, some
// blocks become plazas (fountain) or parks (grass, trees), the rest are split into lots with buildings whose height
// grows towards downtown. Bounded (~1 km²) instead of streamed: everything is a handful of draw calls (one merged
// ground/road mesh + instanced buildings, neon trims, lamps, trees), cheap enough for phones.
// Collisions: buildings (boxes), roundabout islands, fountains, tree trunks, lamp posts (circles) and the city edge,
// through a 32 m spatial hash. The returned `track` is a stub so physics.js / main.js work unchanged.
import * as THREE from 'three';
import { mulberry } from './endless.js';
import { PHYS } from './config.js';

export const CITY_TOD = { force: 'vapor', over: { fogN: 120, fogF: 540 } };

const C = (h) => new THREE.Color(h);
const COL = {
  asphalt: C('#262433'), asphalt2: C('#2b2839'), line: C('#e9e4f5'), yellow: C('#ffd23f'), walk: C('#7b7596'), walk2: C('#857fa1'),
  curb: C('#a49fc0'), grass: C('#2f8f6a'), grass2: C('#35996f'), plaza: C('#d98bbd'), plaza2: C('#c47cb0'), stone: C('#bdb6d6'),
  water: C('#46e6ff'), island: C('#2c9c78'), cross: C('#d8d3ea'),
};
const BUILD_COLS = ['#2b2350', '#3a2a63', '#22325e', '#4a2a5c', '#2a3d63', '#5a2c55', '#1f2a4a', '#35305c', '#433a6e', '#26384f'];
const PASTEL = ['#f2a7cf', '#9fe3ec', '#c9b3f5', '#ffd1a8', '#a8f0d0', '#f7c6e0'];
const NEON = ['#ff3fd2', '#2de2e6', '#ffb02e', '#a77bff', '#ff5a8a', '#7dff9a'];

export function buildOpenCity(def, opts = {}) {
  const seed = (def.seed ?? opts.seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
  const mobile = !!opts.mobile;
  const R = mulberry(seed ^ 0x9e3779b9);
  const pick = (a) => a[Math.floor(R() * a.length)];

  // ---------- grid ----------
  const NB = 9;
  const X = [0], Z = [0];
  for (let i = 0; i < NB; i++) { X.push(X[i] + 78 + R() * 42); Z.push(Z[i] + 78 + R() * 42); }
  const cx0 = X[NB] / 2, cz0 = Z[NB] / 2;
  for (let i = 0; i <= NB; i++) { X[i] -= cx0; Z[i] -= cz0; }
  const avenue = (i) => i % 3 === 0;
  const hwV = X.map((_, i) => (avenue(i) ? 11 : 8)); // vertical line x = X[i]
  const hwH = Z.map((_, j) => (avenue(j) ? 11 : 8)); // horizontal line z = Z[j]
  const hOn = [], vOn = []; // hOn[i][j]: z = Z[j], X[i]..X[i+1]; vOn[i][j]: x = X[i], Z[j]..Z[j+1]
  for (let i = 0; i <= NB; i++) { hOn.push(new Array(NB + 1).fill(i < NB)); vOn.push(new Array(NB + 1).fill(true)); }
  for (let i = 0; i <= NB; i++) vOn[i][NB] = false;
  const deg = (i, j) => (i < NB && hOn[i][j] ? 1 : 0) + (i > 0 && hOn[i - 1][j] ? 1 : 0) + (j < NB && vOn[i][j] ? 1 : 0) + (j > 0 && vOn[i][j - 1] ? 1 : 0);
  function connected() {
    const seen = new Uint8Array((NB + 1) * (NB + 1)), st = [0];
    seen[0] = 1;
    let cnt = 1;
    while (st.length) {
      const id = st.pop(), i = id % (NB + 1), j = (id / (NB + 1)) | 0;
      const nb = [];
      if (i < NB && hOn[i][j]) nb.push(id + 1);
      if (i > 0 && hOn[i - 1][j]) nb.push(id - 1);
      if (j < NB && vOn[i][j]) nb.push(id + NB + 1);
      if (j > 0 && vOn[i][j - 1]) nb.push(id - NB - 1);
      for (const q of nb) if (!seen[q]) { seen[q] = 1; cnt++; st.push(q); }
    }
    return cnt === (NB + 1) * (NB + 1);
  }
  // remove interior street segments -> T-junctions and merged blocks
  for (let tries = 0, removed = 0; tries < 200 && removed < 16; tries++) {
    const horiz = R() < 0.5, i = 1 + Math.floor(R() * (NB - 1)), j = 1 + Math.floor(R() * (NB - 1));
    if (horiz) {
      if (avenue(j) || !hOn[i][j]) continue;
      hOn[i][j] = false;
      if (deg(i, j) < 2 || deg(i + 1, j) < 2 || !connected()) { hOn[i][j] = true; continue; }
    } else {
      if (avenue(i) || !vOn[i][j]) continue;
      vOn[i][j] = false;
      if (deg(i, j) < 2 || deg(i, j + 1) < 2 || !connected()) { vOn[i][j] = true; continue; }
    }
    removed++;
  }

  // ---------- road raster (2 m) for building / prop placement ----------
  const PAD = 70, RES = 2;
  const minX = X[0] - PAD, minZ = Z[0] - PAD, maxX = X[NB] + PAD, maxZ = Z[NB] + PAD;
  const GW = Math.ceil((maxX - minX) / RES), GH = Math.ceil((maxZ - minZ) / RES);
  const road = new Uint8Array(GW * GH);
  const cellOf = (x, z) => { const gx = Math.floor((x - minX) / RES), gz = Math.floor((z - minZ) / RES); return gx < 0 || gz < 0 || gx >= GW || gz >= GH ? -1 : gz * GW + gx; };
  function rasterRect(x0, z0, x1, z1) {
    for (let gz = Math.max(0, Math.floor((z0 - minZ) / RES)); gz <= Math.min(GH - 1, Math.floor((z1 - minZ) / RES)); gz++)
      for (let gx = Math.max(0, Math.floor((x0 - minX) / RES)); gx <= Math.min(GW - 1, Math.floor((x1 - minX) / RES)); gx++) road[gz * GW + gx] = 1;
  }
  function rasterPoly(test, x0, z0, x1, z1) {
    for (let gz = Math.max(0, Math.floor((z0 - minZ) / RES)); gz <= Math.min(GH - 1, Math.floor((z1 - minZ) / RES)); gz++)
      for (let gx = Math.max(0, Math.floor((x0 - minX) / RES)); gx <= Math.min(GW - 1, Math.floor((x1 - minX) / RES)); gx++)
        if (test(minX + (gx + 0.5) * RES, minZ + (gz + 0.5) * RES)) road[gz * GW + gx] = 1;
  }
  const rectFree = (x0, z0, x1, z1) => {
    for (let gz = Math.floor((z0 - minZ) / RES); gz <= Math.floor((z1 - minZ) / RES); gz++)
      for (let gx = Math.floor((x0 - minX) / RES); gx <= Math.floor((x1 - minX) / RES); gx++) {
        if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) return false;
        if (road[gz * GW + gx]) return false;
      }
    return true;
  };

  // grid roads
  const segs = []; // { x0, z0, x1, z1, hw, dir: 'h'|'v' }
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) {
    if (i < NB && hOn[i][j]) segs.push({ x0: X[i], z0: Z[j], x1: X[i + 1], z1: Z[j], hw: hwH[j], dir: 'h', a: [i, j], b: [i + 1, j] });
    if (j < NB && vOn[i][j]) segs.push({ x0: X[i], z0: Z[j], x1: X[i], z1: Z[j + 1], hw: hwV[i], dir: 'v', a: [i, j], b: [i, j + 1] });
  }
  for (const s of segs) {
    if (s.dir === 'h') rasterRect(s.x0 - hwV[s.a[0]], s.z0 - s.hw, s.x1 + hwV[s.b[0]], s.z0 + s.hw);
    else rasterRect(s.x0 - s.hw, s.z0 - hwH[s.a[1]], s.x0 + s.hw, s.z1 + hwH[s.b[1]]);
  }

  // diagonal boulevards: a Y fork out of one central crossing
  const fi = 3 + Math.floor(R() * 4), fj = 3 + Math.floor(R() * 4);
  const ends = [[0, NB], [NB, NB], [0, 0], [NB, 0]];
  const e1 = pick(ends), e2 = ends.filter((e) => e[0] === e1[0] || e[1] === e1[1]).filter((e) => e !== e1)[Math.floor(R() * 2)];
  const diags = [[fi, fj, e1[0], e1[1]], [fi, fj, e2[0], e2[1]]].map(([a, b, c, d]) => ({ x0: X[a], z0: Z[b], x1: X[c], z1: Z[d], hw: 9 }));
  const nearSeg = (s, x, z) => {
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / L2));
    return Math.hypot(x - s.x0 - dx * t, z - s.z0 - dz * t);
  };
  for (const d of diags) rasterPoly((x, z) => nearSeg(d, x, z) < d.hw + 0.5, Math.min(d.x0, d.x1) - 12, Math.min(d.z0, d.z1) - 12, Math.max(d.x0, d.x1) + 12, Math.max(d.z0, d.z1) + 12);
  const onDiag = (x, z, m) => diags.some((d) => nearSeg(d, x, z) < d.hw + m);

  // roundabouts at plain 4-way crossings away from the diagonals
  const rounds = [];
  for (let tries = 0; tries < 120 && rounds.length < 4; tries++) {
    const i = 1 + Math.floor(R() * (NB - 1)), j = 1 + Math.floor(R() * (NB - 1));
    if (deg(i, j) !== 4 || onDiag(X[i], Z[j], 30) || rounds.some((r) => Math.abs(r.i - i) + Math.abs(r.j - j) < 3)) continue;
    const rr = Math.max(hwV[i], hwH[j]) + 10;
    rounds.push({ i, j, x: X[i], z: Z[j], r: rr, island: rr - 10.5 });
    rasterPoly((x, z) => Math.hypot(x - X[i], z - Z[j]) < rr + 0.5, X[i] - rr - 2, Z[j] - rr - 2, X[i] + rr + 2, Z[j] + rr + 2);
  }

  // ---------- blocks ----------
  const blocks = [];
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
    const x0 = X[i] + (vOn[i][j] ? hwV[i] : 0), x1 = X[i + 1] - (vOn[i + 1][j] ? hwV[i + 1] : 0);
    const z0 = Z[j] + (hOn[i][j] ? hwH[j] : 0), z1 = Z[j + 1] - (hOn[i][j + 1] ? hwH[j + 1] : 0);
    const dc = Math.hypot((X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2) / Math.hypot(cx0, cz0);
    blocks.push({ i, j, x0, z0, x1, z1, kind: 'lots', dc });
  }
  const free = blocks.filter((b) => !onDiag((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 25));
  for (let n = 0; n < 3 && free.length; n++) free.splice(Math.floor(R() * free.length), 1)[0].kind = 'plaza';
  for (let n = 0; n < 6 && free.length; n++) free.splice(Math.floor(R() * free.length), 1)[0].kind = 'park';
  const parks = blocks.filter((b) => b.kind === 'park');

  // ---------- geometry writer (static merged mesh) ----------
  const pos = [], col = [];
  const tri = (a, b, c, color) => { for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); col.push(color.r, color.g, color.b); } };
  // quad with an upward (or given) facing fix
  function quad(a, b, c, d, color, up = true) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    if ((ny >= 0) === up) { tri(a, b, c, color); tri(a, c, d, color); } else { tri(a, c, b, color); tri(a, d, c, color); }
  }
  const flat = (x0, z0, x1, z1, y, color) => quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color);
  function slab(x0, z0, x1, z1, h, top, side) {
    flat(x0, z0, x1, z1, h, top);
    const s = (a, b) => { const v = [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]]]; tri(v[0], v[1], v[2], side); tri(v[0], v[2], v[3], side); tri(v[0], v[2], v[1], side); tri(v[0], v[3], v[2], side); };
    s([x0, z0], [x1, z0]); s([x1, z0], [x1, z1]); s([x1, z1], [x0, z1]); s([x0, z1], [x0, z0]);
  }
  // oriented strip from (x0,z0) to (x1,z1), half width hw, at height y
  function strip(x0, z0, x1, z1, hw, y, color, ext = 0) {
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, tx = (x1 - x0) / L, tz = (z1 - z0) / L, nx = -tz, nz = tx;
    const ax = x0 - tx * ext, az = z0 - tz * ext, bx = x1 + tx * ext, bz = z1 + tz * ext;
    quad([ax + nx * hw, y, az + nz * hw], [bx + nx * hw, y, bz + nz * hw], [bx - nx * hw, y, bz - nz * hw], [ax - nx * hw, y, az - nz * hw], color);
  }
  function disc(x, z, r, y, color, seg = 28) {
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      tri([x, y, z], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], color);
      // make sure it faces up
      const o = pos.length - 9;
      const ny = (pos[o + 5] - pos[o + 2]) * (pos[o + 6] - pos[o]) - (pos[o + 3] - pos[o]) * (pos[o + 8] - pos[o + 2]);
      if (ny < 0) for (let q = 0; q < 3; q++) { const t = pos[o + 3 + q]; pos[o + 3 + q] = pos[o + 6 + q]; pos[o + 6 + q] = t; }
    }
  }
  function cylinder(x, z, r, h, y0, top, side, seg = 16) {
    disc(x, z, r, y0 + h, top, seg);
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r];
      const q0 = [p0[0], y0 + h, p0[2]], q1 = [p1[0], y0 + h, p1[2]];
      tri(p0, q1, p1, side); tri(p0, q0, q1, side);
    }
  }

  // block slabs (sidewalks / parks / plazas)
  const SLAB = 0.12;
  for (const b of blocks) {
    if (b.kind === 'park') {
      slab(b.x0, b.z0, b.x1, b.z1, SLAB, COL.walk, COL.curb);
      flat(b.x0 + 3, b.z0 + 3, b.x1 - 3, b.z1 - 3, SLAB + 0.01, COL.grass);
    } else if (b.kind === 'plaza') {
      slab(b.x0, b.z0, b.x1, b.z1, SLAB, COL.walk, COL.curb);
      const T = 6;
      for (let x = b.x0 + 3; x < b.x1 - 3; x += T) for (let z = b.z0 + 3; z < b.z1 - 3; z += T)
        flat(x, z, Math.min(x + T, b.x1 - 3), Math.min(z + T, b.z1 - 3), SLAB + 0.01, ((Math.floor((x - b.x0) / T) + Math.floor((z - b.z0) / T)) & 1) ? COL.plaza : COL.plaza2);
    } else slab(b.x0, b.z0, b.x1, b.z1, SLAB, COL.walk, COL.curb);
  }
  // roads: asphalt over the whole street, dashed centre lines between crossings, zebra crossings
  const ROADY = 0.04;
  for (const s of segs) {
    const ha = s.dir === 'h' ? hwV[s.a[0]] : hwH[s.a[1]], hb = s.dir === 'h' ? hwV[s.b[0]] : hwH[s.b[1]];
    strip(s.x0, s.z0, s.x1, s.z1, s.hw, ROADY, (s.a[0] + s.a[1]) & 1 ? COL.asphalt : COL.asphalt2, Math.max(ha, hb));
    const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), tx = (s.x1 - s.x0) / L, tz = (s.z1 - s.z0) / L;
    const big = s.hw > 9;
    for (let d = ha + 7; d < L - hb - 7; d += 9) {
      const x = s.x0 + tx * d, z = s.z0 + tz * d;
      if (rounds.some((r) => Math.hypot(r.x - x, r.z - z) < r.r + 2) || onDiag(x, z, 1)) continue;
      if (big) { for (const o of [-0.35, 0.35]) strip(x - tz * o, z + tx * o, x + tx * 4.5 - tz * o, z + tz * 4.5 + tx * o, 0.15, ROADY + 0.02, COL.yellow); }
      else strip(x, z, x + tx * 4.5, z + tz * 4.5, 0.15, ROADY + 0.02, COL.line);
    }
    // zebra crossings at both ends
    for (const [d0, dirS] of [[ha + 1.5, 1], [L - hb - 1.5, -1]]) {
      if (L < ha + hb + 12) continue;
      const x = s.x0 + tx * d0, z = s.z0 + tz * d0;
      if (rounds.some((r) => Math.hypot(r.x - x, r.z - z) < r.r + 4) || onDiag(x, z, 3)) continue;
      for (let o = -s.hw + 1; o < s.hw - 1; o += 1.6) strip(x - tz * o, z + tx * o, x + tx * 3 * dirS - tz * o, z + tz * 3 * dirS + tx * o, 0.4, ROADY + 0.02, COL.cross);
    }
  }
  // diagonals ride on top of the blocks they cross
  for (const d of diags) {
    strip(d.x0, d.z0, d.x1, d.z1, d.hw, SLAB + 0.05, COL.asphalt, 4);
    const L = Math.hypot(d.x1 - d.x0, d.z1 - d.z0), tx = (d.x1 - d.x0) / L, tz = (d.z1 - d.z0) / L;
    for (let s = 20; s < L - 20; s += 9) strip(d.x0 + tx * s, d.z0 + tz * s, d.x0 + tx * (s + 4.5), d.z0 + tz * (s + 4.5), 0.18, SLAB + 0.07, COL.yellow);
  }
  // roundabouts: paved disc over the crossing + raised green island with a neon ring
  const circles = []; // collision circles [x, z, r]
  for (const r of rounds) {
    disc(r.x, r.z, r.r, SLAB + 0.06, COL.asphalt, 36);
    cylinder(r.x, r.z, r.island + 0.6, 0.35, 0, COL.stone, COL.curb, 24);
    cylinder(r.x, r.z, r.island, 0.15, 0.35, COL.island, COL.island, 24);
    circles.push([r.x, r.z, r.island + 0.6]);
  }
  // plazas: fountain in the middle
  for (const b of blocks.filter((q) => q.kind === 'plaza')) {
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    cylinder(x, z, 6, 0.9, 0, COL.stone, COL.stone, 20);
    cylinder(x, z, 5.2, 0.05, 0.9, COL.water, COL.water, 20);
    cylinder(x, z, 0.9, 4.5, 0.9, COL.stone, COL.stone, 8);
    circles.push([x, z, 6]);
  }
  const groundGeo = new THREE.BufferGeometry();
  groundGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  groundGeo.computeVertexNormals();

  // ---------- buildings (instanced) ----------
  const boxes = []; // collision AABBs [x0, z0, x1, z1]
  const bInst = []; // [cx, cz, w, d, h, color]
  const trims = []; // neon [cx, y, cz, sx, sy, sz, color]
  function lots(x0, z0, x1, z1, depth, b) {
    const w = x1 - x0, d = z1 - z0, lim = 22 + R() * 22;
    if ((w > lim || d > lim) && depth < 6) {
      if (w >= d) { const m = x0 + w * (0.35 + R() * 0.3); lots(x0, z0, m, z1, depth + 1, b); lots(m, z0, x1, z1, depth + 1, b); }
      else { const m = z0 + d * (0.35 + R() * 0.3); lots(x0, z0, x1, m, depth + 1, b); lots(x0, m, x1, z1, depth + 1, b); }
      return;
    }
    const g = 1 + R() * 1.5;
    let a0 = x0 + g, c0 = z0 + g, a1 = x1 - g, c1 = z1 - g;
    if (a1 - a0 < 8 || c1 - c0 < 8) return;
    if (!rectFree(a0 - 1, c0 - 1, a1 + 1, c1 + 1)) return;
    const down = Math.max(0, 1 - b.dc * 1.15);
    const tall = R() < 0.18 + down * 0.5;
    let h = tall ? 24 + R() * 30 + down * down * (40 + R() * 80) : 7 + R() * 16;
    if (mobile) h = Math.min(h, 110);
    const pastel = !tall && R() < 0.35;
    const color = pastel ? pick(PASTEL) : pick(BUILD_COLS);
    const cx = (a0 + a1) / 2, cz = (c0 + c1) / 2, bw = a1 - a0, bd = c1 - c0;
    bInst.push([cx, cz, bw, bd, h, color]);
    boxes.push([a0, c0, a1, c1]);
    // setback tower on top of big tall ones
    if (tall && bw > 16 && bd > 16 && R() < 0.6) {
      const h2 = h * (0.25 + R() * 0.4);
      bInst.push([cx, cz, bw * 0.6, bd * 0.6, h + h2, color]);
    }
    // neon roof outline / facade band
    if ((tall && R() < 0.75) || (pastel && R() < 0.5)) {
      const neon = pick(NEON), y = pastel ? h - 0.6 : h - 0.3, t = 0.35;
      trims.push([cx, y, c0 - 0.05, bw + 0.2, t, t, neon], [cx, y, c1 + 0.05, bw + 0.2, t, t, neon], [a0 - 0.05, y, cz, t, t, bd + 0.2, neon], [a1 + 0.05, y, cz, t, t, bd + 0.2, neon]);
      if (pastel) trims.push([cx, 3.6, c0 - 0.1, bw * 0.7, 0.5, 0.2, pick(NEON)], [cx, 3.6, c1 + 0.1, bw * 0.7, 0.5, 0.2, pick(NEON)]);
    }
    if (tall && R() < 0.4) trims.push([cx, h + 4, cz, 0.3, 8, 0.3, '#ff2050']); // antenna light
  }
  for (const b of blocks) if (b.kind === 'lots') lots(b.x0 + 3, b.z0 + 3, b.x1 - 3, b.z1 - 3, 0, b);

  // ---------- trees, palms, lamps ----------
  const trees = []; // [x, z, scale, kind 0 round 1 palm, color]
  for (const b of parks) {
    const n = Math.floor(((b.x1 - b.x0) * (b.z1 - b.z0)) / (mobile ? 260 : 150));
    for (let k = 0, tries = 0; k < n && tries < n * 6; tries++) {
      const x = b.x0 + 6 + R() * (b.x1 - b.x0 - 12), z = b.z0 + 6 + R() * (b.z1 - b.z0 - 12);
      if (!rectFree(x - 2, z - 2, x + 2, z + 2) || trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 5)) continue;
      const palm = R() < 0.3;
      trees.push([x, z, 0.8 + R() * 0.6, palm ? 1 : 0, palm ? '#2fd6a0' : pick(['#ff7ac8', '#c58cff', '#5fe0c0', '#ff9ad5', '#7fd0ff'])]);
      circles.push([x, z, 0.7]);
      k++;
    }
  }
  for (const r of rounds) trees.push([r.x, r.z, 1.6, 1, '#2fd6a0']);
  // palms along the avenues' sidewalks, street lamps along the streets
  const lamps = []; // [x, z, yaw, color]
  const lampEvery = mobile ? 46 : 32;
  for (const s of segs) {
    const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), tx = (s.x1 - s.x0) / L, tz = (s.z1 - s.z0) / L, nx = -tz, nz = tx;
    const ha = s.dir === 'h' ? hwV[s.a[0]] : hwH[s.a[1]], hb = s.dir === 'h' ? hwV[s.b[0]] : hwH[s.b[1]];
    for (const side of [-1, 1]) {
      let k = side > 0 ? 0 : 0.5;
      for (let d = ha + 6 + k * lampEvery; d < L - hb - 6; d += lampEvery) {
        const off = s.hw + 1.4, x = s.x0 + tx * d + nx * off * side, z = s.z0 + tz * d + nz * off * side;
        const c = cellOf(x, z);
        if (c < 0 || road[c]) continue;
        if (avenue(s.dir === 'h' ? s.a[1] : s.a[0]) && Math.floor(d / lampEvery) % 2) { trees.push([x, z, 1.1 + R() * 0.3, 1, '#2fd6a0']); circles.push([x, z, 0.5]); continue; }
        lamps.push([x, z, Math.atan2(-nx * side, -nz * side), (Math.floor(d / lampEvery) + (side > 0 ? 1 : 0)) & 1 ? '#ff4fd8' : '#46eaff']);
        circles.push([x, z, 0.35]);
      }
    }
  }

  // ---------- scene ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14052e);
  scene.fog = new THREE.Fog(0x14052e, 120, 540);
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a6a3a, 2.2));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);
  const disposables = [];
  const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x3a3550 }));
  scene.add(groundPlane);
  disposables.push(groundPlane.geometry, groundPlane.material);
  const worldMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const groundMesh = new THREE.Mesh(groundGeo, worldMat);
  scene.add(groundMesh);
  disposables.push(groundGeo, worldMat);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col3 = new THREE.Color();
  const inst = (geo, mat, list, place) => {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    mesh.count = list.length;
    list.forEach((it, k) => { place(it, k); mesh.setMatrixAt(k, m4.compose(v, q, sc)); mesh.setColorAt(k, col3); });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    disposables.push(geo, mat);
    return mesh;
  };
  // buildings with procedural lit windows (world-space grid on the side faces, per-instance random)
  const bMat = new THREE.MeshLambertMaterial({ flatShading: true });
  bMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWP;\nvarying vec3 vWN;\nvarying float vSeed;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 cwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vWP = cwp.xyz;
      vWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal); vSeed = float(gl_InstanceID);`);
    sh.fragmentShader = 'varying vec3 vWP;\nvarying vec3 vWN;\nvarying float vSeed;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (abs(vWN.y) < 0.5) {
        float uu = abs(vWN.x) > 0.5 ? vWP.z : vWP.x;
        vec2 qq = vec2(uu / 3.4, (vWP.y - 1.2) / 3.6);
        vec2 id = floor(qq), ff = fract(qq);
        float win = step(0.2, ff.x) * step(ff.x, 0.8) * step(0.25, ff.y) * step(ff.y, 0.8) * step(0.0, qq.y);
        win *= 1.0 - smoothstep(0.35, 0.6, fwidth(qq.x) + fwidth(qq.y));
        float hh = fract(sin(dot(id + vSeed * 1.37, vec2(12.9898, 78.233))) * 43758.5453);
        float lit = step(0.5, hh);
        vec3 wc = mix(vec3(1.0, 0.42, 0.85), vec3(0.35, 0.95, 1.0), step(0.6, fract(hh * 7.0)));
        wc = mix(wc, vec3(1.0, 0.82, 0.5), step(0.85, fract(hh * 13.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.02, 0.07), win * (1.0 - lit));
        totalEmissiveRadiance += wc * win * lit * 0.85;
      }`);
  };
  const unitBox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  inst(unitBox, bMat, bInst, ([x, z, w, d, h, c]) => { v.set(x, 0, z); q.identity(); sc.set(w, h, d); col3.set(c); });
  inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ fog: true }), trims, ([x, y, z, sx, sy, sz, c]) => { v.set(x, y, z); q.identity(); sc.set(sx, sy, sz); col3.set(c); });
  // lamps: pole + arm (one box each, dark) and a glowing head
  const poleGeo = new THREE.BoxGeometry(0.28, 7, 0.28).translate(0, 3.5, 0);
  const armGeo = new THREE.BoxGeometry(0.2, 0.2, 2.6).translate(0, 7, 1.2);
  const merged = mergeTwo(poleGeo, armGeo);
  poleGeo.dispose(); armGeo.dispose();
  inst(merged, new THREE.MeshLambertMaterial({ color: 0x2a2440 }), lamps, ([x, z, yaw]) => { v.set(x, 0, z); q.setFromAxisAngle(Y, yaw); sc.set(1, 1, 1); col3.set('#ffffff'); });
  inst(new THREE.BoxGeometry(0.7, 0.3, 1.4), new THREE.MeshBasicMaterial({ fog: true }), lamps, ([x, z, yaw, c]) => {
    v.set(x + Math.sin(yaw) * 2.3, 6.85, z + Math.cos(yaw) * 2.3); q.setFromAxisAngle(Y, yaw); sc.set(1, 1, 1); col3.set(c);
  });
  // trees: trunk + canopy (round trees: icosahedron, palms: drooping star)
  const trunks = trees.map((t) => t);
  inst(new THREE.CylinderGeometry(0.25, 0.4, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ flatShading: true }), trunks, ([x, z, s, k]) => {
    v.set(x, 0, z); q.identity(); sc.set(s, k ? 7 * s : 3 * s, s); col3.set(k ? '#8a5a7a' : '#5a3a4a');
  });
  const round = trees.filter((t) => !t[3]), palms = trees.filter((t) => t[3]);
  inst(new THREE.IcosahedronGeometry(2.4, 0), new THREE.MeshLambertMaterial({ flatShading: true }), round, ([x, z, s, , c]) => { v.set(x, 3 * s + 1.6 * s, z); q.identity(); sc.set(s, s * 1.1, s); col3.set(c); });
  inst(new THREE.ConeGeometry(3.4, 1.4, 6).rotateX(Math.PI), new THREE.MeshLambertMaterial({ flatShading: true }), palms, ([x, z, s, , c]) => { v.set(x, 7 * s, z); q.setFromAxisAngle(Y, x * 0.37); sc.set(s, s, s); col3.set(c); });
  // city edge: low neon fence
  const fence = [];
  const ex0 = X[0] - 40, ex1 = X[NB] + 40, ez0 = Z[0] - 40, ez1 = Z[NB] + 40;
  fence.push([(ex0 + ex1) / 2, 1, ez0, ex1 - ex0, 0.4, 0.4, '#ff3fd2'], [(ex0 + ex1) / 2, 1, ez1, ex1 - ex0, 0.4, 0.4, '#ff3fd2'],
    [ex0, 1, (ez0 + ez1) / 2, 0.4, 0.4, ez1 - ez0, '#2de2e6'], [ex1, 1, (ez0 + ez1) / 2, 0.4, 0.4, ez1 - ez0, '#2de2e6']);
  inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ fog: true }), fence, ([x, y, z, sx, sy, sz, c]) => { v.set(x, y, z); q.identity(); sc.set(sx, sy, sz); col3.set(c); });

  // ---------- collision: spatial hash over boxes + circles ----------
  const CELL = 32, HW = Math.ceil((maxX - minX) / CELL), HH = Math.ceil((maxZ - minZ) / CELL);
  const hash = Array.from({ length: HW * HH }, () => []);
  const addHash = (x0, z0, x1, z1, item) => {
    for (let gz = Math.max(0, Math.floor((z0 - minZ) / CELL)); gz <= Math.min(HH - 1, Math.floor((z1 - minZ) / CELL)); gz++)
      for (let gx = Math.max(0, Math.floor((x0 - minX) / CELL)); gx <= Math.min(HW - 1, Math.floor((x1 - minX) / CELL)); gx++) hash[gz * HW + gx].push(item);
  };
  for (const b of boxes) addHash(b[0], b[1], b[2], b[3], { box: b });
  for (const c of circles) addHash(c[0] - c[2], c[1] - c[2], c[0] + c[2], c[1] + c[2], { circle: c });

  const CAR_R = 1.5;
  let odo = 0;
  function resolve(car, nx, nz, pen, s) {
    car.x += nx * pen; car.z += nz * pen;
    const vn = -(car.vx * nx + car.vz * nz); // speed into the obstacle
    if (vn <= 0) return 0;
    const tvx = car.vx + vn * nx, tvz = car.vz + vn * nz, vt = Math.hypot(tvx, tvz);
    const keepT = vt > 0 ? Math.max(0, vt - vn * PHYS.BARRIER_FRICTION * (s.mass / 750)) / vt : 0;
    car.vx = tvx * keepT + nx * vn * PHYS.BARRIER_RESTITUTION;
    car.vz = tvz * keepT + nz * vn * PHYS.BARRIER_RESTITUTION;
    car.yawRate *= 0.4;
    car.loc.nx = -nx; car.loc.nz = -nz; car.loc.d = 1; car.d = 1; // sparks on the obstacle side (effects() in main.js)
    return vn;
  }
  function collide(car, s, dt) {
    let hit = 0;
    const gx = Math.floor((car.x - minX) / CELL), gz = Math.floor((car.z - minZ) / CELL);
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      const X2 = gx + ox, Z2 = gz + oz;
      if (X2 < 0 || Z2 < 0 || X2 >= HW || Z2 >= HH) continue;
      for (const it of hash[Z2 * HW + X2]) {
        if (it.box) {
          const [a0, c0, a1, c1] = it.box;
          const px = Math.max(a0, Math.min(a1, car.x)), pz = Math.max(c0, Math.min(c1, car.z));
          let dx = car.x - px, dz = car.z - pz, d = Math.hypot(dx, dz);
          if (d >= CAR_R) continue;
          if (d < 1e-4) { // centre inside the box: push out through the nearest face
            const e = [car.x - a0, a1 - car.x, car.z - c0, c1 - car.z], m = Math.min(...e), k = e.indexOf(m);
            dx = k === 0 ? -1 : k === 1 ? 1 : 0; dz = k === 2 ? -1 : k === 3 ? 1 : 0; d = 0;
            hit = Math.max(hit, resolve(car, dx, dz, m + CAR_R, s));
          } else hit = Math.max(hit, resolve(car, dx / d, dz / d, CAR_R - d, s));
        } else {
          const [x, z, r] = it.circle;
          const dx = car.x - x, dz = car.z - z, d = Math.hypot(dx, dz);
          if (d >= r + CAR_R || d < 1e-4) continue;
          hit = Math.max(hit, resolve(car, dx / d, dz / d, r + CAR_R - d, s));
        }
      }
    }
    // city edge
    const edges = [[car.x - (ex0 + 2), 1, 0], [(ex1 - 2) - car.x, -1, 0], [car.z - (ez0 + 2), 0, 1], [(ez1 - 2) - car.z, 0, -1]];
    for (const [d, nx, nz] of edges) if (d < CAR_R) hit = Math.max(hit, resolve(car, nx, nz, CAR_R - d, s));
    if (hit) car.hit = Math.max(car.hit, hit);
    car.speed = Math.hypot(car.vx, car.vz);
    odo += car.speed * dt;
  }

  // ---------- track stub for physics.js / main.js ----------
  // spawn: on the central avenue crossing, heading along an existing segment
  const si = R() < 0.5 ? 3 : 6, sj = 4; // avenues are never removed
  const spawn = { x: X[si] - 4, z: (Z[sj] + Z[sj + 1]) / 2, yaw: 0 };
  const fill = (v0) => new Float32Array(8).fill(v0);
  const inPark = (x, z) => parks.some((b) => x > b.x0 + 3 && x < b.x1 - 3 && z > b.z0 + 3 && z < b.z1 - 3);
  const track = {
    def, open: true, n: 8, step: 2, length: Infinity, checkpoints: [], sectors: [],
    px: fill(spawn.x), pz: fill(spawn.z), tx: fill(Math.sin(spawn.yaw)), tz: fill(Math.cos(spawn.yaw)), k: fill(0),
    halfWidth: 10, barrier: 1e9, gripMul: 1, seed,
    // no centreline: "distance" 0 on pavement, far out on park grass (-> grass grip, dust)
    locate(x, z, hint, out) {
      out.idx = 4; out.t = 0; out.global = false;
      if (inPark(x, z)) { out.d = 30; out.dist = 30; } else { out.d = 0; out.dist = 0; }
      return out;
    },
    distance() { return odo; },
    reset() { odo = 0; },
    collide,
  };

  // ---------- minimap overview ----------
  const overview = {
    x0: minX + PAD * 0.6, z0: minZ + PAD * 0.6, x1: maxX - PAD * 0.6, z1: maxZ - PAD * 0.6,
    draw(c, mx, my, scale) {
      const poly = (pts, fill) => { c.beginPath(); pts.forEach(([x, z], k) => c[k ? 'lineTo' : 'moveTo'](mx(x), my(z))); c.closePath(); c.fillStyle = fill; c.fill(); };
      for (const b of blocks) poly([[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]], b.kind === 'park' ? 'rgba(47,214,160,0.55)' : b.kind === 'plaza' ? 'rgba(255,120,200,0.5)' : 'rgba(0,0,0,0.35)');
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineCap = 'round';
      for (const s of [...segs, ...diags]) { c.lineWidth = Math.max(1.2, s.hw * 1.6 * scale); c.beginPath(); c.moveTo(mx(s.x0), my(s.z0)); c.lineTo(mx(s.x1), my(s.z1)); c.stroke(); }
      for (const r of rounds) { c.fillStyle = '#ff4fd8'; c.beginPath(); c.arc(mx(r.x), my(r.z), Math.max(2, r.island * scale * 1.6), 0, 6.2832); c.fill(); }
    },
  };

  const world = { scene, sun, dispose: () => { scene.traverse((o) => o.isInstancedMesh && o.dispose()); disposables.forEach((d) => d.dispose()); } };
  const decor = { update() {}, dispose() {} };
  const stats = { buildings: bInst.length, lamps: lamps.length, trees: trees.length, rounds: rounds.length, diags: diags.length, tris: pos.length / 9 };
  return { track, world, decor, overview, stats, spawn };
}

const Y = new THREE.Vector3(0, 1, 0);
function mergeTwo(a, b) {
  const A = a.index ? a.toNonIndexed() : a, B = b.index ? b.toNonIndexed() : b;
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) {
    const pa = A.attributes[k].array, pb = B.attributes[k].array, out = new Float32Array(pa.length + pb.length);
    out.set(pa); out.set(pb, pa.length);
    g.setAttribute(k, new THREE.BufferAttribute(out, 3));
  }
  if (A !== a) A.dispose(); if (B !== b) B.dispose();
  return g;
}
