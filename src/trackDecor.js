// Track-specific props, picked by track.def.decor (generic trackside dressing lives in scenery.js):
//   sakura  - steep low-poly mountains hugging the valley, a distant snowy range that follows the camera,
//             torii gates over the road, stone lanterns, pagodas and drifting cherry petals
//   desert  - mesas near the road and on the horizon, saguaro cacti
//   coast   - sea + beach on the south side, lighthouse, pier and boats
//   airfield- hangars, control tower, parked planes, windsock
// Draw calls: one merged static mesh, plus one horizon ring and one instanced petal mesh where used.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK } from './config.js';
import { rng, distToTrack } from './track.js';
import { box, part } from './carModel.js';

const B = TRACK.BARRIER_DIST;
const cone = (r, h, seg, sx = 1, sz = 1) => new THREE.ConeGeometry(r, h, seg).scale(sx, 1, sz);
const cyl = (r0, r1, h, seg) => new THREE.CylinderGeometry(r0, r1, h, seg);

export function buildDecor(track, scene, mobile) {
  const kind = track.def.decor;
  const none = { update() {}, dispose() {} };
  if (!BUILD[kind]) return none;
  const R = rng(0x5eed + track.n);
  const parts = [], ring = [], disposables = [], glow = new Map(); // glow: '#hex' -> geometries (unlit neon, one mesh per colour)
  const ctx = makeCtx(track, R, parts, ring);
  ctx.glow = (hex, list) => { if (!glow.has(hex)) glow.set(hex, []); glow.get(hex).push(...list); };
  const extra = BUILD[kind](ctx, mobile) || {};

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  disposables.push(mat);
  const add = (list) => {
    if (!list.length) return null;
    const g = mergeGeometries(list);
    list.forEach((p) => p.dispose());
    const m = new THREE.Mesh(g, mat);
    scene.add(m);
    disposables.push(g);
    return m;
  };
  const statics = add(parts);
  const glows = [];
  for (const [hex, list] of glow) {
    const g = mergeGeometries(list.map((p) => { p.deleteAttribute('color'); return p; }));
    list.forEach((p) => p.dispose());
    const m = new THREE.MeshBasicMaterial({ color: hex });
    const mesh = new THREE.Mesh(g, m);
    scene.add(mesh); glows.push(mesh); disposables.push(g, m);
  }
  const ringMesh = add(ring); // built around the origin, follows the camera: an unreachable horizon
  const petals = extra.petals ? makePetals(scene, mobile ? 110 : 260) : null;
  if (petals) disposables.push(petals);

  return {
    update(dt, cam) {
      if (ringMesh) ringMesh.position.set(cam.position.x, 0, cam.position.z);
      petals?.update(dt, cam);
    },
    dispose() {
      for (const m of [statics, ringMesh, ...glows]) m?.removeFromParent();
      disposables.forEach((d) => d.dispose());
    },
  };
}

// placement helpers shared by all decor kinds
function makeCtx(tr, R, parts, ring) {
  const { n, px, pz, tx, tz, k } = tr;
  const wrap = (i) => ((i % n) + n) % n;
  const reserved = []; // [x, z, r] kept free for later (bigger) props
  return {
    tr, R, n, parts, ring,
    // world position `off` meters right (+) / left (-) of sample i
    at: (i, off) => [px[wrap(i)] - tz[wrap(i)] * off, pz[wrap(i)] + tx[wrap(i)] * off],
    yawAt: (i) => Math.atan2(tx[wrap(i)], tz[wrap(i)]),
    // free if the footprint (radius r) stays `min` meters away from the centerline and from reserved spots
    free(x, z, r, min) {
      if (distToTrack(tr, x, z) - r < min) return false;
      return !reserved.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r);
    },
    reserve: (x, z, r) => reserved.push([x, z, r]),
    straight(i, span) { for (let j = -span; j <= span; j++) if (Math.abs(k[wrap(i + j)]) > 1 / 400) return false; return true; },
    // adds local-space parts placed at (x, z) rotated by yaw
    put(list, x, z, yaw = 0, s = 1, out = parts) {
      for (const g of list) { if (s !== 1) g.scale(s, s, s); g.rotateY(yaw); g.translate(x, 0, z); out.push(g); }
    },
    pick: (a) => a[Math.floor(R() * a.length)],
  };
}

// steep low-poly peaks scattered just outside the run-off (never on the road or camera sight lines)
function mountains(c, count, minGap, cols, snowAbove, shape = 'peak') {
  const { R, n } = c;
  for (let tries = 0, made = 0; tries < count * 12 && made < count; tries++) {
    const r = 25 + R() ** 1.5 * 90, side = R() < 0.5 ? -1 : 1;
    const [x, z] = c.at(Math.floor(R() * n), side * (B + minGap + r * 0.9 + R() * 120));
    if (!c.free(x, z, r, B + minGap)) continue;
    c.put(shape === 'mesa' ? mesa(c, r) : peak(c, r, cols, snowAbove), x, z, R() * 6.28);
    made++;
  }
}
function peak(c, r, cols, snowAbove, hMul = 1) {
  const h = r * (1.3 + c.R() * 1.1) * hMul, sx = 0.75 + c.R() * 0.5, seg = 5 + Math.floor(c.R() * 3);
  const out = [part(cone(r, h, seg, sx), 0, h / 2, 0, c.pick(cols))];
  if (h > snowAbove) out.push(part(cone(r * 0.32, h * 0.32, seg, sx * 1.03, 1.03), 0, h * 0.84 + 0.3, 0, '#f1f4f7'));
  return out;
}
function mesa(c, r) {
  const h = 18 + c.R() * 40, cols = ['#b5653a', '#c97b45', '#a85a35', '#bf7042'];
  const seg = 6 + Math.floor(c.R() * 3);
  return [
    part(cyl(r * 0.8, r, h * 0.6, seg), 0, h * 0.3, 0, c.pick(cols)),
    part(cyl(r * 0.72, r * 0.8, h * 0.4, seg), 0, h * 0.8, 0, c.pick(cols)),
    part(cyl(r * 0.73, r * 0.73, 0.6, seg), 0, h + 0.3, 0, '#d9a066'),
  ];
}
// distant ring (local space around the camera)
function horizon(c, count, make) {
  for (let i = 0; i < count; i++) {
    const a = ((i + c.R() * 0.7) / count) * Math.PI * 2, d = 560 + c.R() * 140;
    c.put(make(i), Math.cos(a) * d, Math.sin(a) * d, c.R() * 6.28, 1, c.ring);
  }
}
// spots on straights, `gap` samples apart, away from the start line
function straightSpots(c, want, gap, span) {
  const out = [], start = Math.floor(c.R() * c.n);
  for (let s = 0; s < c.n && out.length < want; s += 7) {
    const i = (start + s) % c.n;
    if (i < 80 || i > c.n - 60 || !c.straight(i, span)) continue;
    if (out.some((j) => Math.min(Math.abs(i - j), c.n - Math.abs(i - j)) < gap)) continue;
    out.push(i);
  }
  return out;
}

const BUILD = {
  sakura(c, mobile) {
    const { R } = c;
    const VERM = '#d0362a';
    // torii over the road on straights (beams above the chase camera, pillars outside the barriers)
    const w = B + 1.6;
    for (const i of straightSpots(c, 5, 140, 22)) {
      const [x, z] = c.at(i, 0);
      c.put([
        part(cyl(0.75, 0.85, 17, 8), -w, 8.5, 0, VERM), part(cyl(0.75, 0.85, 17, 8), w, 8.5, 0, VERM),
        box(2 * w + 3, 0.9, 1, 0, 13.8, 0, VERM),
        box(2 * w + 8, 1.1, 1.9, 0, 16.6, 0, '#26211f'), box(2 * w + 6, 0.7, 1.5, 0, 15.8, 0, VERM),
        box(1.2, 2.2, 0.6, 0, 14.9, 0, '#26211f'),
        box(2.2, 0.8, 2.2, -w, 0.4, 0, '#2a2a2a'), box(2.2, 0.8, 2.2, w, 0.4, 0, '#2a2a2a'),
      ], x, z, c.yawAt(i)); // local x = across the road
      // stone lanterns lining the approach
      for (const j of [-48, -32, -16, 16, 32]) for (const s of [-1, 1]) {
        const [lx, lz] = c.at(i + j, s * (B + 3));
        c.put(lantern(), lx, lz, R() * 6.28);
      }
      c.reserve(x, z, 30);
    }
    // pagodas off the road
    for (let tries = 0, made = 0; tries < 300 && made < 2; tries++) {
      const i = Math.floor(R() * c.n), [x, z] = c.at(i, (R() < 0.5 ? -1 : 1) * (B + 40 + R() * 60));
      if (!c.free(x, z, 9, B + 26)) continue;
      c.put(pagoda(), x, z, R() * 6.28);
      c.reserve(x, z, 40);
      made++;
    }
    const forest = ['#3d6b3f', '#4a7a45', '#406f44', '#56804a', '#6f6a62'];
    mountains(c, mobile ? 45 : 80, 26, forest, 105);
    horizon(c, mobile ? 20 : 28, (i) => (i === 3
      ? [part(cone(260, 330, 9), 0, 165, 0, '#5d7083'), part(cone(95, 120, 9, 1.03, 1.03), 0, 270.5, 0, '#f1f4f7')] // the big lone volcano
      : peak(c, 110 + R() * 90, ['#4b6450', '#55705a', '#5d6f6a'], 200, 1.15)));
    return { petals: true };
  },

  desert(c, mobile) {
    mountains(c, mobile ? 22 : 36, 30, null, 1e9, 'mesa');
    horizon(c, mobile ? 18 : 26, () => mesa(c, 60 + c.R() * 110).map((g) => g.scale(1, 2.2, 1)));
    for (let tries = 0, made = 0; tries < 1200 && made < (mobile ? 70 : 140); tries++) {
      const [x, z] = c.at(Math.floor(c.R() * c.n), (c.R() < 0.5 ? -1 : 1) * (B + 4 + c.R() * 70));
      if (!c.free(x, z, 1, B + 3)) continue;
      c.put(cactus(c.R), x, z, c.R() * 6.28, 0.8 + c.R() * 0.6);
      made++;
    }
  },

  coast(c, mobile) {
    // the sea fills everything south of the southernmost bit of road (+z)
    const { tr } = c;
    let minX = Infinity, maxX = -Infinity, maxZ = -Infinity, iz = 0;
    for (let i = 0; i < tr.n; i++) {
      minX = Math.min(minX, tr.px[i]); maxX = Math.max(maxX, tr.px[i]);
      if (tr.pz[i] > maxZ) { maxZ = tr.pz[i]; iz = i; }
    }
    const shore = maxZ + 80, W = maxX - minX + 4000, cx = (minX + maxX) / 2;
    c.parts.push(
      part(new THREE.PlaneGeometry(W, 3000).rotateX(-Math.PI / 2), cx, 0.45, shore + 1500, '#1f8f9a'),
      part(new THREE.PlaneGeometry(W, 36).rotateX(-Math.PI / 2), cx, 0.25, shore - 16, '#e6d3a0'),
      part(new THREE.PlaneGeometry(W, 2.5).rotateX(-Math.PI / 2), cx, 0.5, shore + 1, '#e9f6f6'),
    );
    // lighthouse on the beach + pier and boats
    const lx = tr.px[iz] + 140;
    const lh = [];
    for (let b = 0; b < 5; b++) lh.push(part(cyl(2.6 - b * 0.25, 2.85 - b * 0.25, 4.8, 10), 0, 2.4 + b * 4.8, 0, b % 2 ? '#f2f2f2' : '#d23a2e'));
    lh.push(part(cyl(1.6, 1.6, 2.4, 8), 0, 25.2, 0, '#fff2a8'), part(cone(2.4, 2.4, 8), 0, 27.6, 0, '#2b2b2b'), part(cyl(3.4, 3.4, 0.6, 10), 0, 24, 0, '#2b2b2b'));
    c.put(lh, lx, shore - 12);
    c.put([box(4, 1, 70, 0, 1, 0, '#8a6a45'), ...[-30, -10, 10, 30].map((v) => box(0.6, 2, 0.6, 1.8, 0, v, '#5a4632'))], lx - 260, shore + 30);
    for (let b = 0; b < 5; b++) {
      const bx = lx - 600 + c.R() * 1100, bz = shore + 80 + c.R() * 400;
      c.put([box(3, 1.4, 9, 0, 0.9, 0, '#f2f2f2'), box(2.2, 1.6, 3, 0, 2.3, -1, '#2357d9'), box(0.2, 9, 0.2, 0, 5, 1.5, '#ddd'),
        part(sail(), 0, 0, 0, '#ffffff')],
      bx, bz, c.R() * 6.28);
    }
  },

  airfield(c) {
    // hangars, tower and planes on the left of the long runway straight
    const spots = [[0.07, 60, 'hangar'], [0.1, 60, 'hangar'], [0.13, 60, 'hangar'], [0.045, 95, 'tower'], [0.085, 28, 'plane'], [0.115, 30, 'plane']];
    for (const [f, off, what] of spots) {
      const i = Math.floor(f * c.n), [x, z] = c.at(i, -(B + off)), yaw = c.yawAt(i);
      if (!c.free(x, z, what === 'hangar' ? 22 : 8, B + 10)) continue;
      c.put(what === 'hangar' ? hangar() : what === 'tower' ? tower() : plane(), x, z, yaw - Math.PI / 2); // local +z faces the runway
    }
    const [wx, wz] = c.at(Math.floor(0.2 * c.n), B + 12);
    c.put([part(cyl(0.12, 0.12, 7, 6), 0, 3.5, 0, '#cfd3d8'), part(cone(0.6, 3, 8).rotateX(Math.PI / 2), 0, 6.6, 1.4, '#ff7a1a')], wx, wz, c.R() * 6.28);
  },

  // ---------- drift tracks ----------
  docks(c, mobile) { // container stacks, gantry cranes, the sea on the south side, neon quay lights
    const { R, tr } = c;
    let minX = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < tr.n; i++) { minX = Math.min(minX, tr.px[i]); maxX = Math.max(maxX, tr.px[i]); maxZ = Math.max(maxZ, tr.pz[i]); }
    const shore = maxZ + 60, W = maxX - minX + 4000, cx = (minX + maxX) / 2;
    c.parts.push(part(new THREE.PlaneGeometry(W, 3000).rotateX(-Math.PI / 2), cx, 0.4, shore + 1500, '#1b2f6b'),
      part(new THREE.PlaneGeometry(W, 6).rotateX(-Math.PI / 2), cx, 0.45, shore - 3, '#8f8aa6'));
    c.glow('#ff3fd2', [new THREE.BoxGeometry(W, 0.3, 0.3).translate(cx, 1.2, shore - 0.5)]);
    const CONT = ['#d8452e', '#2e7bd8', '#e8b02a', '#2ea86b', '#b03ad8', '#e0e0e0', '#ff6aa8', '#36c9d6'];
    for (let tries = 0, made = 0; tries < 900 && made < (mobile ? 40 : 75); tries++) {
      const i = Math.floor(R() * c.n), side = R() < 0.5 ? -1 : 1, [x, z] = c.at(i, side * (B + 10 + R() * 60));
      if (z > shore - 12 || !c.free(x, z, 9, B + 6)) continue;
      const yaw = c.yawAt(i) + (R() < 0.3 ? Math.PI / 2 : 0), rows = 1 + Math.floor(R() * 3), cols = 1 + Math.floor(R() * 2), lvl = 1 + Math.floor(R() * 4);
      const list = [];
      for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) for (let l = 0; l < lvl - (R() < 0.3 ? 1 : 0); l++)
        list.push(box(2.5, 2.6, 12, (a - (rows - 1) / 2) * 2.6, 1.3 + l * 2.65, (b - (cols - 1) / 2) * 12.3, c.pick(CONT)));
      c.put(list, x, z, yaw);
      c.reserve(x, z, 10);
      made++;
    }
    for (let tries = 0, made = 0; tries < 300 && made < 4; tries++) { // gantry cranes by the water
      const i = Math.floor(R() * c.n), [x, z] = c.at(i, (R() < 0.5 ? -1 : 1) * (B + 30 + R() * 40));
      if (!c.free(x, z, 14, B + 14)) continue;
      const col = '#e05a2a';
      c.put([box(1.4, 34, 1.4, -8, 17, -6, col), box(1.4, 34, 1.4, 8, 17, -6, col), box(1.4, 34, 1.4, -8, 17, 6, col), box(1.4, 34, 1.4, 8, 17, 6, col),
        box(18, 2, 2, 0, 33, -6, col), box(18, 2, 2, 0, 33, 6, col), box(3, 2.4, 52, 0, 36, 10, '#f0f0f0'), box(5, 4, 5, 0, 38.5, -6, '#3a3f52')], x, z, R() * 6.28);
      c.glow('#ff2050', [new THREE.BoxGeometry(0.8, 0.8, 0.8).rotateY(0).translate(x, 39, z)]);
      c.reserve(x, z, 30);
      made++;
    }
    neonPoles(c, 26, ['#2de2e6', '#ff3fd2']);
    horizon(c, mobile ? 14 : 20, () => { const h = 30 + c.R() * 90; return [box(30 + c.R() * 40, h, 30, 0, h / 2, 0, c.pick(['#3b2a63', '#2a3d63', '#4a2a5c']))]; });
  },

  neonlot(c, mobile) { // empty mall parking lot at dusk: lamp masts, neon billboards, a mall block, palms
    const { R } = c;
    neonPoles(c, 18, ['#ff3fd2', '#2de2e6', '#ffb02e']);
    for (let tries = 0, made = 0; tries < 400 && made < 6; tries++) { // billboards on stilts facing the lot
      const i = Math.floor(R() * c.n), side = R() < 0.5 ? -1 : 1, [x, z] = c.at(i, side * (B + 12 + R() * 20));
      if (!c.free(x, z, 8, B + 8)) continue;
      const yaw = c.yawAt(i) + Math.PI / 2, neon = c.pick(['#ff3fd2', '#2de2e6', '#a77bff', '#ffb02e']);
      c.put([box(0.8, 9, 0.8, -4, 4.5, 0, '#2a2440'), box(0.8, 9, 0.8, 4, 4.5, 0, '#2a2440'), box(14, 6, 0.6, 0, 11, 0, '#1a1430')], x, z, yaw);
      const g = new THREE.BoxGeometry(12.6, 4.6, 0.2).translate(0, 11, 0.4); g.rotateY(yaw); g.translate(x, 0, z);
      const g2 = new THREE.BoxGeometry(12.6, 4.6, 0.2).translate(0, 11, -0.4); g2.rotateY(yaw); g2.translate(x, 0, z);
      c.glow(neon, [g, g2]);
      c.reserve(x, z, 12);
      made++;
    }
    for (let tries = 0, made = 0; tries < 300 && made < 3; tries++) { // mall / arcade blocks
      const i = Math.floor(R() * c.n), [x, z] = c.at(i, (R() < 0.5 ? -1 : 1) * (B + 45 + R() * 40));
      if (!c.free(x, z, 30, B + 25)) continue;
      const yaw = c.yawAt(i), w = 40 + R() * 30, h = 10 + R() * 8;
      c.put([box(w, h, 26, 0, h / 2, 0, c.pick(['#f2a7cf', '#9fe3ec', '#c9b3f5'])), box(w + 2, 1.2, 28, 0, h + 0.6, 0, '#3a2a63')], x, z, yaw);
      const g = new THREE.BoxGeometry(w * 0.7, 1.2, 0.3).translate(0, h - 2.5, 13.2); g.rotateY(yaw); g.translate(x, 0, z);
      const g2 = new THREE.BoxGeometry(w * 0.7, 1.2, 0.3).translate(0, h - 2.5, -13.2); g2.rotateY(yaw); g2.translate(x, 0, z);
      c.glow(c.pick(['#ff3fd2', '#2de2e6']), [g, g2]);
      c.reserve(x, z, 40);
      made++;
    }
    horizon(c, mobile ? 16 : 24, () => { const h = 40 + c.R() * 120; return [box(26 + c.R() * 30, h, 26, 0, h / 2, 0, c.pick(['#2b2350', '#3a2a63', '#22325e', '#4a2a5c']))]; });
  },

  alpine(c, mobile) { // snowy peaks hugging the valley, wooden huts, a distant range
    const { R } = c;
    mountains(c, mobile ? 45 : 80, 24, ['#4f6b55', '#5a7560', '#6c7a74', '#7d8580'], 70);
    horizon(c, mobile ? 20 : 28, () => peak(c, 120 + R() * 100, ['#55607a', '#5d6a86', '#6a6f8a'], 120, 1.3));
    for (let tries = 0, made = 0; tries < 300 && made < 6; tries++) {
      const i = Math.floor(R() * c.n), [x, z] = c.at(i, (R() < 0.5 ? -1 : 1) * (B + 10 + R() * 25));
      if (!c.free(x, z, 6, B + 6)) continue;
      c.put([box(8, 4, 6, 0, 2, 0, '#7a5034'), part(cone(6.2, 3.4, 4), 0, 5.7, 0, '#3a2a2a', Math.PI / 4), box(1.2, 1.2, 0.2, 2, 2.2, 3.05, '#ffd27a')], x, z, R() * 6.28);
      made++;
    }
    neonPoles(c, 8, ['#2de2e6']);
  },

  refinery(c, mobile) { // desert refinery: storage tanks, cracking towers with flares, pipe racks, mesas
    const { R } = c;
    mountains(c, mobile ? 14 : 22, 60, null, 1e9, 'mesa');
    horizon(c, mobile ? 18 : 26, () => mesa(c, 60 + c.R() * 110).map((g) => g.scale(1, 2.2, 1)));
    for (let tries = 0, made = 0; tries < 600 && made < (mobile ? 14 : 24); tries++) {
      const i = Math.floor(R() * c.n), [x, z] = c.at(i, (R() < 0.5 ? -1 : 1) * (B + 14 + R() * 50));
      if (!c.free(x, z, 10, B + 8)) continue;
      if (R() < 0.6) { // tank
        const r = 5 + R() * 5, h = 6 + R() * 6;
        c.put([part(cyl(r, r, h, 14), 0, h / 2, 0, c.pick(['#e8e4dc', '#d8d2c8', '#f0b8d0'])), part(cyl(r * 1.02, r * 1.02, 0.6, 14), 0, h * 0.6, 0, '#ff6aa8')], x, z, 0);
      } else { // tower + flare
        const h = 22 + R() * 18;
        c.put([part(cyl(1.6, 2, h, 8), 0, h / 2, 0, '#b8b0a8'), part(cyl(2.2, 2.2, 1, 8), 0, h * 0.4, 0, '#d8452e'), part(cyl(2.2, 2.2, 1, 8), 0, h * 0.75, 0, '#d8452e'),
          box(6, 0.4, 6, 0, h * 0.4 + 0.7, 0, '#6a6460'), box(6, 0.4, 6, 0, h * 0.75 + 0.7, 0, '#6a6460')], x, z, 0);
        c.glow('#ffb02e', [new THREE.ConeGeometry(0.9, 3.4, 6).translate(x, h + 1.7, z)]);
      }
      c.reserve(x, z, 12);
      made++;
    }
    // pipe racks along a few straights
    for (const i of straightSpots(c, 4, 80, 16)) {
      const side = c.R() < 0.5 ? -1 : 1, list = [];
      for (let k = -30; k <= 30; k += 6) { const [x, z] = c.at(i + k, side * (B + 6)); list.push([x, z]); }
      for (const [x, z] of list) c.put([box(0.5, 4, 0.5, 0, 2, 0, '#6a6460'), box(3, 0.4, 0.5, 0, 4, 0, '#6a6460')], x, z, c.yawAt(i));
      const [x0, z0] = list[0], [x1, z1] = list[list.length - 1], L = Math.hypot(x1 - x0, z1 - z0);
      for (const [o, hex] of [[-0.8, '#c8c0b0'], [0, '#ff6aa8'], [0.8, '#c8c0b0']]) {
        const g = new THREE.CylinderGeometry(0.3, 0.3, L, 6).rotateZ(Math.PI / 2).translate(0, 4.5, o).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
        c.parts.push(part(g, 0, 0, 0, hex));
      }
    }
    for (let tries = 0, made = 0; tries < 800 && made < (mobile ? 40 : 80); tries++) {
      const [x, z] = c.at(Math.floor(c.R() * c.n), (c.R() < 0.5 ? -1 : 1) * (B + 4 + c.R() * 70));
      if (!c.free(x, z, 1, B + 3)) continue;
      c.put(cactus(c.R), x, z, c.R() * 6.28, 0.8 + c.R() * 0.6);
      made++;
    }
    neonPoles(c, 10, ['#ff3fd2', '#2de2e6']);
  },
};

// tall lamp masts just outside the barriers with a glowing head (drift tracks at dusk)
function neonPoles(c, count, cols) {
  const step = Math.max(20, Math.floor(c.n / count));
  for (let k = 0; k < count; k++) {
    const i = Math.floor(k * step + c.R() * 6), side = k & 1 ? 1 : -1, [x, z] = c.at(i, side * (B + 2.2));
    if (!c.free(x, z, 0.5, B + 1.5)) continue;
    c.put([box(0.4, 10, 0.4, 0, 5, 0, '#2a2440'), box(0.3, 0.3, 3, 0, 10, 0, '#2a2440')], x, z, c.yawAt(i) + (side > 0 ? -Math.PI / 2 : Math.PI / 2));
    const g = new THREE.BoxGeometry(1.4, 0.35, 0.8).translate(0, 9.8, 1.6);
    g.rotateY(c.yawAt(i) + (side > 0 ? -Math.PI / 2 : Math.PI / 2)); g.translate(x, 0, z);
    c.glow(cols[k % cols.length], [g]);
  }
}


function sail() {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 1.8, 1.8, 0, 9.2, 1.6, 0, 1.8, 6.5], 3));
  g.computeVertexNormals();
  return g;
}
function lantern() {
  const G = '#9a9a94';
  return [box(1.2, 0.4, 1.2, 0, 0.2, 0, G), box(0.45, 1.3, 0.45, 0, 1.05, 0, G), box(1.0, 0.8, 1.0, 0, 2.1, 0, '#f3d9a0'),
    part(cone(1.0, 0.7, 4), 0, 2.85, 0, G, Math.PI / 4), box(0.25, 0.3, 0.25, 0, 3.3, 0, G)];
}
function pagoda() {
  const out = [box(14, 1.2, 14, 0, 0.6, 0, '#8c8c86')];
  let y = 1.2;
  for (let t = 0; t < 5; t++) {
    const w = 9 - t * 1.3, h = 3.4 - t * 0.2;
    out.push(box(w, h, w, 0, y + h / 2, 0, '#b8402e'), part(cone(w * 0.95, 1.6, 4), 0, y + h + 0.6, 0, '#2f3a3a', Math.PI / 4));
    y += h + 1.2;
  }
  out.push(part(cyl(0.25, 0.25, 6, 6), 0, y + 3, 0, '#c9a227'));
  return out;
}
function cactus(R) {
  const C = '#4f8a3a', h = 4 + R() * 3;
  const out = [box(0.8, h, 0.8, 0, h / 2, 0, C)];
  for (const s of [-1, 1]) if (R() < 0.75) {
    const y = h * (0.35 + R() * 0.3), up = 1.2 + R() * 1.5;
    out.push(box(1.4, 0.6, 0.6, s * 0.9, y, 0, C), box(0.6, up, 0.6, s * 1.5, y + up / 2, 0, C));
  }
  return out;
}
function hangar() {
  return [box(36, 9, 28, 0, 4.5, 0, '#a9b0b8'), part(new THREE.CylinderGeometry(14, 14, 36, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), 0, 9, 0, '#8d949c'),
    box(30, 8, 0.4, 0, 4, 14.1, '#5a6068')];
}
function tower() {
  return [box(6, 16, 6, 0, 8, 0, '#d9dde2'), box(9, 3.6, 9, 0, 17.8, 0, '#5fa8c8'), box(10, 0.6, 10, 0, 19.9, 0, '#3a3f46'), box(0.3, 4, 0.3, 0, 22, 0, '#cfd3d8')];
}
function plane() {
  return [box(1.6, 1.6, 11, 0, 1.6, 0, '#f2f2f2'), box(13, 0.25, 2.2, 0, 1.9, 0.5, '#d8262e'), box(4.4, 0.2, 1.2, 0, 2, -4.8, '#d8262e'),
    box(0.2, 2, 1.4, 0, 3, -4.9, '#d8262e'), box(0.4, 1.2, 0.4, 0, 0.6, 3, '#333'), box(2.6, 0.2, 0.2, 0, 1.6, 5.6, '#333')];
}

// cherry petals drifting in a box that travels with the view (one instanced draw call)
function makePetals(scene, count) {
  const geo = new THREE.PlaneGeometry(0.55, 0.38);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const col = new THREE.Color(), R = Math.random;
  const st = new Float32Array(count * 7); // x y z phase fall spinA spinB
  const H = 45, TOP = 22;
  for (let i = 0; i < count; i++) {
    st.set([(R() - 0.5) * 2 * H, R() * TOP, (R() - 0.5) * 2 * H, R() * 6.28, 0.7 + R() * 0.9, 1 + R() * 3, 0.5 + R() * 2], i * 7);
    mesh.setColorAt(i, col.set(R() < 0.7 ? '#f7b6cf' : R() < 0.5 ? '#fbd9e6' : '#ffffff'));
  }
  scene.add(mesh);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(), fwd = new THREE.Vector3();
  let t = 0, first = true;
  const wrap = (a, c) => c + ((((a - c + H) % (2 * H)) + 2 * H) % (2 * H)) - H;
  return {
    update(dt, cam) {
      t += dt;
      cam.getWorldDirection(fwd);
      const cx = cam.position.x + fwd.x * 22, cz = cam.position.z + fwd.z * 22; // around the car, where the eye is
      for (let i = 0, o = 0; i < count; i++, o += 7) {
        const ph = st[o + 3];
        if (first) { st[o] += cx; st[o + 2] += cz; }
        st[o] = wrap(st[o] + (1.6 + Math.sin(t * 0.9 + ph) * 0.9) * dt, cx);
        st[o + 2] = wrap(st[o + 2] + (0.7 + Math.cos(t * 0.7 + ph * 1.3) * 0.9) * dt, cz);
        st[o + 1] -= st[o + 4] * dt;
        if (st[o + 1] < 0) st[o + 1] += TOP;
        q.setFromEuler(e.set(t * st[o + 5] + ph, t * st[o + 6], ph));
        v.set(st[o], st[o + 1], st[o + 2]);
        mesh.setMatrixAt(i, m4.compose(v, q, v.distanceToSquared(cam.position) < 100 ? zero : one)); // right at the lens they look huge
      }
      first = false;
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}
