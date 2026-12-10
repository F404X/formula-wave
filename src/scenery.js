// Procedural trackside dressing for any track, deterministic per track id: vegetation, grandstands,
// crowd, flags, tents, marshal posts, boards, tyre walls, buildings, hills and clouds.
// Draw calls: every static prop is baked into ONE merged vertex-colored mesh; crowd and flags are two
// instanced meshes animated in the vertex shader (one shared time uniform, no per-instance CPU work);
// clouds are one mesh with a softer fog.
//
// Per-track options, all optional: track.def.scenery = {
//   trees: 1,                 // vegetation density multiplier (0 = none)
//   treeKinds: ['pine', ...], // keys of TREE_KINDS; repeat a kind to make it more common
//   grass: '#5aa843',         // trackside grass (runoff, tufts)
//   ground: '#4f9a3a',        // open ground beyond the barriers (also tints the hills)
//   crowd: 1,                 // spectator density multiplier (0 = empty stands)
//   buildings: true,          // false = no generic block buildings (pit building stays)
//   clipSouth: null,          // meters: nothing placed further than this south (+z) of the southernmost road point (e.g. sea)
// }
import * as THREE from 'three';
import { TRACK, CAMERA } from './config.js';
import { rng } from './track.js';
import { box, part } from './carModel.js';

const B = TRACK.BARRIER_DIST;
const ico = (r, sx = 1, sy = 1, sz = 1) => new THREE.IcosahedronGeometry(r, 0).scale(sx, sy, sz);
const cone = (r, h, seg) => new THREE.ConeGeometry(r, h, seg);
const TRUNK = '#6b4a2b';

export const TREE_KINDS = {
  pine: () => [[box(0.5, 1.8, 0.5, 0, 0.9, 0, TRUNK), 0], [part(cone(2.5, 4, 6), 0, 3.8, 0, '#2f7a32'), 1], [part(cone(1.8, 3.2, 6), 0, 6.1, 0, '#3b8e3a'), 1]],
  snowpine: () => [[box(0.5, 1.8, 0.5, 0, 0.9, 0, TRUNK), 0], [part(cone(2.5, 4, 6), 0, 3.8, 0, '#2c6e3a'), 1], [part(cone(1.8, 3.2, 6), 0, 6.1, 0, '#eef3f6'), 0]],
  round: () => [[box(0.5, 2.4, 0.5, 0, 1.2, 0, TRUNK), 0], [part(ico(2.3, 1, 0.9, 1), 0, 4.3, 0, '#4f9a35'), 1]],
  poplar: () => [[box(0.4, 1.2, 0.4, 0, 0.6, 0, TRUNK), 0], [part(cone(1.25, 7, 6), 0, 4.6, 0, '#3c8a3a'), 1]],
  bush: () => [[part(ico(1.3, 1, 0.7, 1), 0, 0.75, 0, '#3f8a35'), 1]],
  sakura: () => [[box(0.45, 2.2, 0.45, 0, 1.1, 0, '#4a3228'), 0], [part(ico(2.4, 1.15, 0.8, 1.15), 0, 3.9, 0, '#f4a6c6'), 1], [part(ico(1.5), 0.6, 4.9, 0.3, '#f9c9dc'), 1]],
  autumn: () => [[box(0.5, 2.4, 0.5, 0, 1.2, 0, TRUNK), 0], [part(ico(2.3, 1, 0.9, 1), 0, 4.3, 0, '#d9822b'), 1], [part(ico(1.4), -0.7, 5.2, 0.4, '#c9502a'), 1]],
  palm: () => [[box(0.35, 6, 0.35, 0, 3, 0, '#8a6a45'), 0],
    ...[0, 1, 2, 3, 4, 5].map((j) => [part(new THREE.BoxGeometry(3.2, 0.1, 0.7).translate(1.5, 0, 0).rotateZ(-0.35).rotateY(j * 1.047), 0, 6, 0, '#2e8b3e'), 1])],
};
const DEFAULTS = { trees: 1, treeKinds: ['pine', 'pine', 'round', 'round', 'poplar', 'bush'], grass: '#5aa843', ground: '#4f9a3a', crowd: 1, buildings: true, clipSouth: null };

export function sceneryOptions(def) {
  const o = { ...DEFAULTS, ...(def.scenery || {}) };
  o.treeKinds = (o.treeKinds || []).filter((k) => k in TREE_KINDS);
  if (!o.treeKinds.length) o.treeKinds = DEFAULTS.treeKinds;
  return o;
}

const SHIRTS = ['#d8262e', '#2357d9', '#f2c014', '#e8e8e8', '#1fa37a', '#ff7a1a', '#8e44d9', '#19b5d6', '#e85d9a', '#333740', '#f2f2f2', '#c0392b'];
const BRIGHT = ['#e8463a', '#f2c014', '#2357d9', '#1fa37a', '#f2f2f2', '#1b1b1f', '#ff7a1a', '#8e44d9', '#19b5d6'];
const FLOWERS = ['#f2f2f2', '#f2d024', '#e85d9a', '#9b59d0', '#e8463a', '#ff9a3c'];

// ---------- CPU templates (flat arrays), baked into world space ----------
const downFacing = (p, t) => {
  const ax = p[t + 3] - p[t], ay = p[t + 4] - p[t + 1], az = p[t + 5] - p[t + 2];
  const bx = p[t + 6] - p[t], by = p[t + 7] - p[t + 1], bz = p[t + 8] - p[t + 2];
  const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  return ny < -0.99 * Math.hypot(nx, ny, nz);
};
// parts: [vertex-colored non-indexed geometry, tintable 0/1]; faces pointing straight down are dropped (never seen)
function tpl(parts, cull = true) {
  const pos = [], col = [], mask = [];
  for (const [g, m] of parts) {
    const p = g.attributes.position.array, c = g.attributes.color.array;
    for (let t = 0; t < p.length; t += 9) {
      if (cull && downFacing(p, t)) continue;
      for (let v = t; v < t + 9; v++) { pos.push(p[v]); col.push(c[v]); }
      mask.push(m, m, m);
    }
    g.dispose();
  }
  return { pos, col, mask };
}

let TPL = null; // built once, plain arrays (no GPU resources)
function templates() {
  if (TPL) return TPL;
  const stand = [];
  const seats = ['#d8262e', '#2357d9', '#f2c014', '#e8e8e8'];
  for (let s = 0; s < 4; s++) {
    stand.push([box(22, 0.9 + s * 1.2, 2.4, 0, (0.9 + s * 1.2) / 2, s * 2.4, '#7d838c'), 0]);
    stand.push([box(21.4, 0.3, 1.2, 0, 1.05 + s * 1.2, s * 2.4 - 0.5, seats[s]), 0]);
  }
  stand.push([box(23, 0.3, 6, 0, 7.6, 6.2, '#b8bcc4'), 0]);
  for (const x of [-10.5, 10.5]) stand.push([box(0.4, 7.4, 0.4, x, 3.8, 8.6, '#9aa0a8'), 0]);

  const R = rng(77);
  const boards = [];
  for (let b = 0; b < 10; b++) {
    const pick = () => BRIGHT[Math.floor(R() * BRIGHT.length)];
    const bg = pick();
    let fg = pick(); if (fg === bg) fg = '#f2f2f2';
    const p = [[box(6, 0.9, 0.12, 0, 0.45, 0, bg), 0]];
    const kind = b % 4, z = -0.08;
    if (kind === 0) for (let s = 0; s < 2; s++) p.push([box(6, 0.14, 0.04, 0, 0.25 + s * 0.4, z, s ? fg : pick()), 0]);
    else if (kind === 1) for (let s = 0; s < 3; s++) p.push([box(1.4, 0.6, 0.04, -2 + s * 2, 0.45, z, s % 2 ? fg : pick()), 0]);
    else if (kind === 2) for (let s = 0; s < 3; s++) for (const d of [-1, 1]) p.push([part(new THREE.BoxGeometry(0.75, 0.16, 0.04).rotateZ(d * 0.75), -1.6 + s * 1.3, 0.45 + d * 0.13, z, fg), 0]);
    else for (let s = 0; s < 3; s++) p.push([part(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 8).rotateX(Math.PI / 2), -1.8 + s * 1.8, 0.45, z, s === 1 ? pick() : fg), 0]);
    boards.push(tpl(p, false));
  }
  const flowers = [0, 1, 2].map(() => tpl(Array.from({ length: 7 }, () => {
    const a = R() * 6.28, r = R() * 1.6;
    return [part(new THREE.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2), Math.cos(a) * r, 0.12 + R() * 0.1, Math.sin(a) * r, '#ffffff'), 1];
  })));
  const cloud = [0, 1, 2].map(() => tpl(Array.from({ length: 4 }, (_, j) =>
    [part(ico(1, 1.5, 0.5, 1), (j - 1.5) * (0.9 + R() * 0.5), R() * 0.25, (R() - 0.5) * 0.9, '#ffffff'), 1]), false));

  TPL = {
    trees: Object.fromEntries(Object.entries(TREE_KINDS).map(([k, f]) => [k, tpl(f())])),
    stand: tpl(stand, false),
    cube: tpl([[box(1, 1, 1, 0, 0.5, 0, '#ffffff'), 1]]),
    tent: tpl([[box(6, 2.4, 6, 0, 1.2, 0, '#f2f2f2'), 0], [part(cone(4.5, 2.4, 4), 0, 3.6, 0, '#ffffff', Math.PI / 4), 1]]),
    post: tpl([[box(1.8, 2.2, 1.8, 0, 1.1, 0, '#eeeeee'), 0], [box(1.84, 0.4, 1.84, 0, 1.7, 0, '#ff7a1a'), 0], [box(2.1, 0.22, 2.1, 0, 2.31, 0, '#ff7a1a'), 0],
      [box(0.08, 1.4, 0.08, 0.8, 3.1, 0.8, '#cfd3d8'), 0], [box(0.7, 0.45, 0.04, 1.15, 3.55, 0.8, '#f2c014'), 0]]),
    tyres: tpl([[box(2.1, 1.3, 0.9, 0, 0.65, 0, '#18181b'), 0], [box(2.12, 0.28, 0.92, 0, 0.85, 0, '#ffffff'), 1]]),
    tuft: tpl([[part(cone(0.3, 0.8, 3), 0, 0.4, 0, '#ffffff'), 1]]),
    hill: tpl([[part(cone(1, 1, 8), 0, 0.5, 0, '#ffffff'), 1]]),
    boards, flowers, cloud,
  };
  return TPL;
}

// Appends templates (rotated about Y, scaled, translated, optionally tinted) into one geometry.
function baker(maxZ = Infinity) {
  const P = [], C = [];
  return {
    add(t, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, tint = null) {
      if (z > maxZ) return;
      const c = Math.cos(ry), s = Math.sin(ry), p = t.pos, k = t.col, m = t.mask;
      for (let v = 0, i = 0; v < m.length; v++, i += 3) {
        const X = p[i] * sx, Y = p[i + 1] * sy, Z = p[i + 2] * sz;
        P.push(x + X * c + Z * s, y + Y, z - X * s + Z * c);
        if (tint && m[v]) C.push(k[i] * tint.r, k[i + 1] * tint.g, k[i + 2] * tint.b);
        else C.push(k[i], k[i + 1], k[i + 2]);
      }
    },
    // flat-shaded materials derive normals from screen derivatives, so no normal attribute is needed
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      const u = new Uint8Array(C.length);
      for (let i = 0; i < C.length; i++) u[i] = Math.min(255, Math.round(C[i] * 255));
      g.setAttribute('color', new THREE.BufferAttribute(u, 3, true));
      return g;
    },
  };
}

// ---------- animated instanced props (crowd, flags) ----------
// aAnim: x = color source (0 vertex, 1 instance color, 2 skin), y = bob, z = waving arm, w = flag sway weight
function animGeometry(parts) {
  const pos = [], col = [], anim = [];
  for (const [g, src, bob, arm, sway, cull] of parts) {
    const p = g.attributes.position.array, c = g.attributes.color.array;
    for (let t = 0; t < p.length; t += 9) {
      if (cull && downFacing(p, t)) continue;
      for (let v = t; v < t + 9; v += 3) {
        pos.push(p[v], p[v + 1], p[v + 2]); col.push(c[v], c[v + 1], c[v + 2]);
        anim.push(src, bob, arm, sway ? Math.max(0, p[v]) / sway : 0);
      }
    }
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aAnim', new THREE.Float32BufferAttribute(anim, 4));
  return g;
}
const personGeometry = () => animGeometry([
  [box(0.55, 1.2, 0.34, 0, 0.6, 0, '#ffffff'), 1, 1, 0, 0, true],
  [box(0.3, 0.3, 0.3, 0, 1.36, 0, '#ffffff'), 2, 1, 0, 0, true],
  [box(0.14, 0.62, 0.14, 0.35, 0.99, 0, '#ffffff'), 1, 1, 1, 0, false], // pivots at the shoulder (0.35, 1.3)
]);
const flagGeometry = () => animGeometry([
  [part(new THREE.CylinderGeometry(0.07, 0.07, 8, 4), 0, 4, 0, '#cfd3d8'), 0, 0, 0, 0, true],
  [box(2.6, 1.5, 0.06, 1.35, 7.15, 0, '#ffffff'), 1, 0, 0, 2.7, false],
  [box(2.6, 0.36, 0.08, 1.35, 7.15, 0, '#f2f2f2'), 0, 0, 0, 2.7, false],
]);

function animMaterial(uTime) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'attribute vec4 aAnim;\nuniform float uTime;\n' + sh.vertexShader
      .replace('#include <color_vertex>', `
        float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 cc = color;
        if (aAnim.x > 1.5) cc = mix(vec3(0.8, 0.45, 0.28), vec3(0.12, 0.05, 0.025), fract(ph * 13.7));
        else if (aAnim.x > 0.5) cc *= instanceColor.rgb;
        vColor = vec4(cc, 1.0);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float tt = uTime * (0.8 + 0.4 * ph) + ph * 50.0;
        if (aAnim.z > 0.5 && ph > 0.55) {
          float a = 2.4 + 0.5 * sin(tt * 8.0);
          vec2 d = transformed.xy - vec2(0.35, 1.3);
          transformed.xy = vec2(0.35, 1.3) + mat2(cos(a), sin(a), -sin(a), cos(a)) * d;
        }
        transformed.y += aAnim.y * 0.25 * max(0.0, sin(tt * 6.0)) * step(0.3, fract(ph * 7.3));
        transformed.z += aAnim.w * 0.35 * sin(uTime * 8.0 + ph * 6.28 - transformed.x * 1.6);`);
  };
  return m;
}

// ---------- placement grid: distance to centerline, camera sight lines, occupied footprints ----------
function makeGrid(tr, bb) {
  const CS = 3, R = 63, pad = R + 9, x0 = bb.minX - pad, z0 = bb.minZ - pad;
  const W = Math.ceil((bb.maxX - bb.minX + 2 * pad) / CS), H = Math.ceil((bb.maxZ - bb.minZ + 2 * pad) / CS);
  const d2 = new Float32Array(W * H).fill(R * R), mask = new Uint8Array(W * H), occ = new Uint8Array(W * H);
  const rc = Math.ceil(R / CS);
  for (let i = 0; i < tr.n; i++) {
    const px = tr.px[i], pz = tr.pz[i], gx = Math.floor((px - x0) / CS), gz = Math.floor((pz - z0) / CS);
    for (let z = Math.max(0, gz - rc); z <= Math.min(H - 1, gz + rc); z++) {
      const dz = z0 + (z + 0.5) * CS - pz, row = z * W;
      for (let x = Math.max(0, gx - rc); x <= Math.min(W - 1, gx + rc); x++) {
        const dx = x0 + (x + 0.5) * CS - px, d = dx * dx + dz * dz;
        if (d < d2[row + x]) d2[row + x] = d;
      }
    }
  }
  const cell = (x, z) => {
    const gx = Math.floor((x - x0) / CS), gz = Math.floor((z - z0) / CS);
    return gx < 0 || gz < 0 || gx >= W || gz >= H ? -1 : gz * W + gx;
  };
  const paint = (arr, x, z, r) => {
    const gx = Math.floor((x - x0) / CS), gz = Math.floor((z - z0) / CS), rc2 = Math.ceil(r / CS);
    for (let zz = Math.max(0, gz - rc2); zz <= Math.min(H - 1, gz + rc2); zz++)
      for (let xx = Math.max(0, gx - rc2); xx <= Math.min(W - 1, gx + rc2); xx++)
        if ((x0 + (xx + 0.5) * CS - x) ** 2 + (z0 + (zz + 0.5) * CS - z) ** 2 <= r * r) arr[zz * W + xx] = 1;
  };
  return {
    dist: (x, z) => { const c = cell(x, z); return c < 0 ? R : Math.sqrt(d2[c]); },
    blocked: (x, z) => { const c = cell(x, z); return c >= 0 && mask[c] === 1; },
    taken: (x, z) => { const c = cell(x, z); return c >= 0 && occ[c] === 1; },
    mark: (x, z, r) => paint(mask, x, z, r),
    take: (x, z, r) => paint(occ, x, z, r),
  };
}

// Simulates the chase camera (heading lag, distance) around the lap at a fast and a slow pace and
// marks the ground under every camera->car sight line: nothing tall may stand there.
function markCameraPaths(tr, G) {
  const el = (CAMERA.PITCH_DEG * Math.PI) / 180;
  for (const [vmax, alat] of [[92, 32], [36, 12]]) {
    let yaw = Math.atan2(tr.tx[0], tr.tz[0]);
    for (let lap = 0; lap < 2; lap++) for (let i = 0; i < tr.n; i++) {
      const v = Math.min(vmax, Math.sqrt(alat / Math.max(1e-5, Math.abs(tr.k[i]))));
      let dy = Math.atan2(tr.tx[i], tr.tz[i]) - yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      yaw += dy * (1 - Math.exp((-CAMERA.YAW_LERP * tr.step) / v));
      if (lap === 0 || i % 2) continue;
      const back = (CAMERA.DIST_MIN + (CAMERA.DIST_MAX - CAMERA.DIST_MIN) * Math.min(1, v / 92)) * Math.cos(el);
      const fx = Math.sin(yaw), fz = Math.cos(yaw), nx = -tr.tz[i], nz = tr.tx[i];
      for (const lat of [-5, 0, 5]) { // the car is not always on the centerline
        const cx = tr.px[i] + nx * lat, cz = tr.pz[i] + nz * lat;
        for (let s = 3; s <= back + 2; s += 2.5) G.mark(cx - fx * s, cz - fz * s, 6);
      }
    }
  }
}

function seedOf(id) {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function buildScenery(tr, mobile, mat, bb, opt) {
  const R = rng(seedOf(tr.def.id));
  const G = makeGrid(tr, bb);
  markCameraPaths(tr, G);
  const T = templates();
  const maxZ = opt.clipSouth == null ? Infinity : bb.maxZ + opt.clipSouth;
  const S = baker(maxZ), CL = baker();
  const crowd = [], flags = []; // [x, y, z, yaw, scale, color]
  const { n, px, pz, tx, tz, k } = tr;
  const dens = mobile ? 0.5 : 1, veg = opt.trees * dens, ppl = opt.crowd;
  const crowdCap = Math.round((mobile ? 1500 : 3600) * Math.min(1.5, ppl));
  const tc = new THREE.Color(), tmp = new THREE.Color();
  const pick = (a) => a[Math.floor(R() * a.length)];
  const wrap = (i) => ((i % n) + n) % n;
  const at = (i, off) => [px[i] - tz[i] * off, pz[i] + tx[i] * off]; // off > 0 = right of the driving direction
  const faceYaw = (i, s) => Math.atan2(-tz[i] * s, tx[i] * s);     // local +z points away from the track on side s
  const local = (x, z, a, u, v) => [x + u * Math.cos(a) + v * Math.sin(a), z - u * Math.sin(a) + v * Math.cos(a)];
  const rectOK = (x, z, a, w, v0, v1, minD) => {
    for (let u = -w / 2; u <= w / 2 + 0.01; u += w / 4) for (let v = v0; v <= v1 + 0.01; v += (v1 - v0) / 2) {
      const [X, Z] = local(x, z, a, u, v);
      if (G.dist(X, Z) < minD || G.taken(X, Z) || G.blocked(X, Z)) return false;
    }
    return true;
  };
  const rectTake = (x, z, a, w, v0, v1) => {
    for (let u = -w / 2; u <= w / 2 + 0.01; u += 2.5) for (let v = v0; v <= v1 + 0.01; v += 2.5) G.take(...local(x, z, a, u, v), 2.2);
  };
  const person = (x, y, z, a) => { if (crowd.length < crowdCap && z <= maxZ) crowd.push([x, y, z, a + (R() - 0.5) * 0.4, 0.9 + R() * 0.2, pick(SHIRTS)]); };
  const WIND = R() * 6.28;
  const flag = (x, z, s) => z <= maxZ && flags.push([x, 0, z, WIND + (R() - 0.5) * 0.6, s, pick(BRIGHT)]);

  // corner apexes (local curvature maxima)
  const apex = [];
  for (let i = 0; i < n; i++) {
    const a = Math.abs(k[i]);
    if (a < 1 / 110) continue;
    let max = true;
    for (let j = -40; j <= 40 && max; j++) if (Math.abs(k[wrap(i + j)]) > a) max = false;
    if (max && !apex.some((p) => Math.min(Math.abs(p - i), n - Math.abs(p - i)) < 40)) apex.push(i);
  }
  const outer = (i) => (k[i] > 0 ? 1 : -1); // turning left -> outside is on the right

  // pit building along the start straight
  {
    const i = Math.floor(0.015 * n), [x, z] = at(i, -(B + 14)), a = Math.atan2(tx[i], tz[i]);
    S.add(T.cube, x, 0, z, a, 16, 8, 160, tc.set('#d9dde2'));
    S.add(T.cube, x, 4.6, z, a, 16.2, 1.4, 160.2, tc.set('#2b3a4a'));
    for (let v = -80; v <= 80; v += 4) G.take(...local(x, z, a, 0, v), 10);
  }

  // grandstands (track definition + outside of tight corners), filled with spectators, flags behind
  const stand = (i, s) => {
    const [x, z] = at(i, s * (B + 6)), a = faceYaw(i, s);
    if (!rectOK(x, z, a, 23, -1.2, 9, B + 3)) return;
    rectTake(x, z, a, 24, -1.5, 10);
    S.add(T.stand, x, 0, z, a);
    for (let row = 0; row < 4; row++) for (let u = -10.4; u <= 10.4; u += 0.82)
      if (R() < 0.82 * ppl) { const [X, Z] = local(x, z, a, u + (R() - 0.5) * 0.2, row * 2.4 - 0.25); person(X, 0.9 + row * 1.2, Z, a); }
    for (const u of [-11.6, 11.6]) if (R() < 0.7) flag(...local(x, z, a, u, 9.6), 1.3);
  };
  for (const [f0, f1, side] of tr.def.stands || []) for (let f = f0; f <= f1; f += 24 / tr.length) stand(Math.floor(f * n) % n, side);
  for (const i of apex) if (R() < 0.85 * Math.min(1, ppl * 1.2)) for (const d of [-12, 0, 12]) stand(wrap(i + d), outer(i));

  // tyre walls behind the barrier and gravel-side crowd banks on the outside of tight corners
  const tyre = new Int8Array(n);
  for (let i = 0; i < n; i++) if (Math.abs(k[i]) > 1 / 75) for (let j = -8; j <= 8; j++) tyre[wrap(i + j)] = outer(i);
  const TYRE_BANDS = ['#d8262e', '#f2f2f2', '#2357d9'];
  for (let i = 0; i < n; i++) if (tyre[i]) {
    const s = tyre[i], [x, z] = at(i, s * (B + 1.2));
    if (G.dist(x, z) >= B - 0.5) S.add(T.tyres, x, 0, z, faceYaw(i, s), 1, 1, 1, tc.set(TYRE_BANDS[Math.floor(i / 2) % 3]));
  }
  const bank = (i0, s, len, p) => {
    for (let j = -len; j <= len; j++) {
      const i = wrap(i0 + j), fall = 1 - Math.abs(j) / (len + 4);
      for (let row = 0; row < 4; row++) for (let q = 0; q < 2; q++) {
        if (R() > p * fall) continue;
        let [x, z] = at(i, s * (B + 3.3 + row * 0.95 + (R() - 0.5) * 0.3));
        x += tx[i] * (q - 0.5); z += tz[i] * (q - 0.5);
        if (G.dist(x, z) > B + 2.5 && !G.taken(x, z) && !G.blocked(x, z)) person(x, 0, z, faceYaw(i, s));
      }
    }
  };
  bank(0, 1, 50, 0.8 * ppl);
  for (const i of apex) if (R() < 0.9) bank(i, outer(i), 36, 0.75 * ppl);

  // flags along the start straight
  for (let j = -60; j <= 60; j += 12) for (const s of [-1, 1]) {
    const i = wrap(j), [x, z] = at(i, s * (B + 2.4));
    if (!G.taken(x, z) && !G.blocked(x, z)) flag(x, z, 1);
  }

  // hospitality tents in small clusters
  for (let c = 0; c < (mobile ? 5 : 8); c++) {
    const i = c === 0 ? Math.floor(0.04 * n) : Math.floor(R() * n), s = c === 0 ? 1 : R() < 0.5 ? -1 : 1;
    const [cx, cz] = at(i, s * (B + 28 + R() * 30)), a = faceYaw(i, s);
    const cnt = 3 + Math.floor(R() * 4);
    let placed = 0;
    for (let t = 0; t < cnt; t++) {
      const [x, z] = local(cx, cz, a, (t - cnt / 2) * 7.5, 0);
      if (!rectOK(x, z, a, 6.5, -3.3, 3.3, B + 18)) continue;
      rectTake(x, z, a, 7, -3.5, 3.5);
      S.add(T.tent, x, 0, z, a + (R() < 0.5 ? 0 : Math.PI / 2), 1, 1, 1, tc.set(pick(BRIGHT)));
      placed++;
    }
    if (placed) flag(...local(cx, cz, a, cnt * 4, 4), 1);
  }

  // marshal posts
  for (let i = 40, c = 0; i < n; i += Math.round(280 / tr.step), c++) {
    const s = c % 2 ? 1 : -1, [x, z] = at(i, s * (B + 3.2));
    if (G.dist(x, z) >= B + 1.5 && !G.blocked(x, z) && !G.taken(x, z)) { S.add(T.post, x, 0, z, faceYaw(i, s)); G.take(x, z, 3); }
  }

  // abstract boards on top of the barrier (6 m, only where the barrier is nearly straight)
  for (let i = 6; i < n - 4; i += 4) {
    if (R() > 0.22 || Math.abs(k[i]) > 1 / 70) continue;
    const s = R() < 0.5 ? -1 : 1, [x, z] = at(i, s * (B + 0.35));
    if (G.dist(x + tx[i] * 3, z + tz[i] * 3) < B - 0.6 || G.dist(x - tx[i] * 3, z - tz[i] * 3) < B - 0.6) continue;
    S.add(pick(T.boards), x, TRACK.BARRIER_HEIGHT, z, faceYaw(i, s));
  }

  // buildings scattered away from the track
  const bcolors = ['#b9bec6', '#d8cbb0', '#8fa6bf', '#c7c9cc', '#a8a29a', '#e3e0d6'];
  for (let tries = 0, cnt = 0; opt.buildings && tries < 3000 && cnt < (mobile ? 40 : 70); tries++) {
    const x = bb.minX - 250 + R() * (bb.maxX - bb.minX + 500), z = bb.minZ - 250 + R() * (bb.maxZ - bb.minZ + 500);
    const w = 12 + R() * 30, d = 12 + R() * 30, a = R() * Math.PI;
    if (!rectOK(x, z, a, w, -d / 2, d / 2, B + 22)) continue;
    rectTake(x, z, a, w + 4, -d / 2 - 2, d / 2 + 2);
    S.add(T.cube, x, 0, z, a, w, 6 + R() * 26, d, tc.set(pick(bcolors)));
    cnt++;
  }

  // vegetation: trackside woods, patchy forest, a treeline ring, bushes, tufts, flowers
  const grass = new THREE.Color(opt.grass), ground = new THREE.Color(opt.ground);
  const w0 = R() * 9, w1 = R() * 9, w2 = R() * 9, w3 = R() * 9;
  const woods = (x, z) => Math.sin(x * 0.009 + w0) * Math.sin(z * 0.011 + w1) + 0.5 * Math.sin(x * 0.023 + w2) * Math.sin(z * 0.019 + w3);
  const tree = (x, z, kind, sc) => {
    const t = 0.85 + R() * 0.3;
    tc.setRGB(t * (0.93 + R() * 0.14), t, t * (0.9 + R() * 0.15));
    S.add(T.trees[kind], x, 0, z, R() * 6.28, sc, sc * (0.9 + R() * 0.3), sc, tc);
  };
  const near = (minOff, span, pow) => {
    const i = Math.floor(R() * n), off = (B + minOff + R() ** pow * span) * (R() < 0.5 ? -1 : 1);
    return at(i, off);
  };
  const place = (want, gen, ok, put) => {
    for (let tries = 0, c = 0; tries < want * 5 && c < want; tries++) { const [x, z] = gen(); if (ok(x, z)) { put(x, z); c++; } }
  };
  const tallOK = (minD) => (x, z) => G.dist(x, z) >= minD && !G.blocked(x, z) && !G.taken(x, z);
  const kinds = opt.treeKinds;
  place(1100 * veg, () => near(6, 70, 1.5), tallOK(B + 5), (x, z) => tree(x, z, pick(kinds), 0.75 + R() * 0.6));
  const ext = 340, inner = 220;
  const anywhere = () => [bb.minX - ext + R() * (bb.maxX - bb.minX + 2 * ext), bb.minZ - ext + R() * (bb.maxZ - bb.minZ + 2 * ext)];
  place(800 * veg, anywhere, (x, z) => woods(x, z) > 0.15 && tallOK(B + 22)(x, z), (x, z) => tree(x, z, pick(kinds), 0.9 + R() * 0.6));
  const inRing = (x, z) => x < bb.minX - inner || x > bb.maxX + inner || z < bb.minZ - inner || z > bb.maxZ + inner;
  place(500 * veg, anywhere, (x, z) => inRing(x, z) && !G.taken(x, z), (x, z) => tree(x, z, pick(kinds), 1 + R() * 0.7));
  place(700 * veg, () => near(1.6, 14, 1.3), (x, z) => G.dist(x, z) >= B + 1.4 && !G.taken(x, z), (x, z) => {
    tc.copy(grass).multiplyScalar(0.7 + R() * 0.25);
    S.add(T.trees.bush, x, 0, z, R() * 6.28, 0.6 + R() * 0.6, 0.6 + R() * 0.5, 0.6 + R() * 0.6, tc);
  });
  place(2600 * veg, () => near(1, 34, 1.6), (x, z) => G.dist(x, z) >= B + 0.9 && !G.taken(x, z), (x, z) => {
    tc.copy(R() < 0.5 ? grass : ground).multiplyScalar(0.62 + R() * 0.5);
    const s = 0.7 + R() * 0.8;
    S.add(T.tuft, x, 0, z, R() * 6.28, s, s * (0.7 + R() * 0.6), s, tc);
  });
  place(260 * veg, () => near(2, 45, 1.4), (x, z) => G.dist(x, z) >= B + 2.5 && !G.taken(x, z), (x, z) => {
    S.add(pick(T.flowers), x, 0, z, R() * 6.28, 0.8 + R() * 0.7, 1, 0.8 + R() * 0.7, tc.set(pick(FLOWERS)));
  });

  // distant hills ringing the area so the edge of the world is never a flat line
  const cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2, hx = (bb.maxX - bb.minX) / 2 + 330, hz = (bb.maxZ - bb.minZ) / 2 + 330;
  const hills = mobile ? 40 : 56;
  for (let h = 0; h < hills; h++) {
    const a = ((h + R() * 0.8) / hills) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const t = Math.min(hx / Math.max(1e-3, Math.abs(c)), hz / Math.max(1e-3, Math.abs(s))) + R() * 220;
    const r = 90 + R() * 110;
    tmp.copy(ground).multiplyScalar(0.55 + R() * 0.25);
    tc.setRGB(tmp.r * 0.95, tmp.g, tmp.b * 1.15 + 0.01);
    S.add(T.hill, cx + c * t, -2, cz + s * t, R() * 6.28, r, 40 + R() * 70, r * (0.7 + R() * 0.5), tc);
  }

  // clouds
  for (let c = 0; c < (mobile ? 16 : 26); c++) {
    const r = 12 + R() * 14;
    CL.add(pick(T.cloud), bb.minX - 500 + R() * (bb.maxX - bb.minX + 1000), 70 + R() * 50, bb.minZ - 500 + R() * (bb.maxZ - bb.minZ + 1000), R() * 6.28, r, r * (0.8 + R() * 0.5), r, tc.set('#eef3f7'));
  }

  // ---------- meshes ----------
  const staticGeo = S.geometry(), cloudGeo = CL.geometry();
  const staticMesh = new THREE.Mesh(staticGeo, mat);
  const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  cloudMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * 0.3);
      #else
        float fogFactor = smoothstep(fogNear * 2.0, fogFar * 1.25, vFogDepth);
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
    #endif`);
  };
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);

  const uTime = { value: 0 };
  const animMat = animMaterial(uTime);
  const tick = () => { uTime.value = (performance.now() / 1000) % 1000; };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const instanced = (geo, list) => {
    const m = new THREE.InstancedMesh(geo, animMat, Math.max(1, list.length));
    m.setColorAt(0, tc.set('#ffffff')); // instanceColor must exist before the shader compiles
    list.forEach(([x, y, z, a, s, col], j) => {
      m.setMatrixAt(j, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, a), sc.set(s, s, s)));
      m.setColorAt(j, tc.set(col));
    });
    m.count = list.length;
    m.onBeforeRender = tick;
    return m;
  };
  const crowdMesh = instanced(personGeometry(), crowd), flagMesh = instanced(flagGeometry(), flags);

  return {
    objects: [staticMesh, crowdMesh, flagMesh, cloudMesh],
    stats: { staticTris: staticGeo.attributes.position.count / 3, crowd: crowd.length, flags: flags.length },
    dispose() {
      [staticGeo, cloudGeo, cloudMat, animMat, crowdMesh.geometry, flagMesh.geometry].forEach((d) => d.dispose());
      crowdMesh.dispose(); flagMesh.dispose();
    },
  };
}
