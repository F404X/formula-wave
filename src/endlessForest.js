// "Serene Forest": a dirt road through a dense low-poly forest, soft mist, calm palette.
// build(w, c, phase) writes one 100 m chunk into a pooled geometry in 5 phases (road, trees left/right, ground cover left/right),
// one phase per frame, so a slow device never sees one long hitch: road ribbons + baked vegetation templates.
// Everything is a pure function of (seed, chunk index), so a chunk rebuilt later looks identical.
import * as THREE from 'three';
import { CH, SAMPLE, MASK, mulberry, pack, shade, mixc, h01, tplOf } from './endless.js';

const ico = (r, sx, sy, sz, x, y, z) => new THREE.IcosahedronGeometry(r, 0).scale(sx, sy, sz).translate(x, y, z);
const cone = (r, h, seg, y) => new THREE.ConeGeometry(r, h, seg).translate(0, y + h / 2, 0);
const cyl = (r0, r1, h, seg, y) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y + h / 2, 0);

const TRUNK = '#5a3d26';
let T = null; // templates (plain arrays, built once)
function templates() {
  if (T) return T;
  const fern = (col) => tplOf([0, 1, 2, 3, 4].map((j) => [new THREE.ConeGeometry(0.16, 1.25, 3).translate(0, 0.62, 0).rotateZ(0.95).rotateY(j * 1.2566), col]));
  T = {
    pine: tplOf([[cyl(0.26, 0.38, 2.6, 5, 0), TRUNK], [cone(2.7, 3.4, 6, 1.7), '#2b6a35'], [cone(2.2, 3.0, 6, 3.7), '#34773a'], [cone(1.5, 2.6, 6, 5.7), '#3d8640'], [cone(0.7, 1.4, 5, 7.6), '#479447']]),
    pine2: tplOf([[cyl(0.26, 0.38, 2.6, 5, 0), TRUNK], [cone(2.7, 3.4, 6, 1.7), '#2f6f33'], [cone(2.2, 3.0, 6, 3.7), '#3a7f3b'], [cone(1.5, 2.6, 6, 5.7), '#468f42'], [cone(0.7, 1.4, 5, 7.6), '#52a049']]),
    spruce: tplOf([[cyl(0.2, 0.3, 2.2, 5, 0), '#4a3322'], [cone(1.9, 3.4, 6, 1.6), '#1f4d36'], [cone(1.6, 3.2, 6, 3.6), '#255a3c'], [cone(1.2, 3.0, 6, 5.6), '#2c6842'], [cone(0.8, 2.6, 5, 7.6), '#337749'], [cone(0.4, 1.6, 5, 9.4), '#3a8650']]),
    oak: tplOf([[cyl(0.34, 0.5, 3.4, 5, 0), '#5d4128'], [ico(2.7, 1, 0.85, 1, 0, 4.6, 0), '#4c9038'], [ico(1.9, 1, 0.85, 1, 1.5, 5.5, 0.5), '#5ea646'], [ico(1.8, 1, 0.85, 1, -1.4, 4.2, -0.6), '#418232']]),
    oakGold: tplOf([[cyl(0.34, 0.5, 3.4, 5, 0), '#5d4128'], [ico(2.7, 1, 0.85, 1, 0, 4.6, 0), '#b8a43a'], [ico(1.9, 1, 0.85, 1, 1.5, 5.5, 0.5), '#cdb94a'], [ico(1.8, 1, 0.85, 1, -1.4, 4.2, -0.6), '#9c8e32']]),
    birch: tplOf([[cyl(0.17, 0.23, 5.4, 5, 0), '#e3dfd2'], [new THREE.CylinderGeometry(0.19, 0.19, 0.18, 5).translate(0, 1.2, 0), '#3a3a3a'], [new THREE.CylinderGeometry(0.19, 0.19, 0.16, 5).translate(0, 2.7, 0), '#3a3a3a'],
      [ico(1.7, 1, 1.15, 1, 0, 6.0, 0), '#8cc152'], [ico(1.2, 1, 1, 1, 0.8, 7.2, 0.3), '#a2d160']]),
    bush: tplOf([[ico(1.1, 1.1, 0.75, 1.1, 0, 0.55, 0), '#3f8a35'], [ico(0.7, 1, 0.8, 1, 0.8, 0.45, 0.3), '#4e9b3f']]),
    bushFlower: tplOf([[ico(1.0, 1.1, 0.7, 1.1, 0, 0.5, 0), '#3b8032'], [ico(0.28, 1, 1, 1, 0.5, 0.95, 0.3), '#f4a6c6'], [ico(0.26, 1, 1, 1, -0.4, 1.0, 0.1), '#f9d34a'], [ico(0.25, 1, 1, 1, 0.1, 1.05, -0.5), '#ffffff']]),
    fern: fern('#3f8a3a'), fern2: fern('#58a044'),
    rock: tplOf([[ico(0.9, 1.25, 0.7, 1, 0, 0.3, 0), '#8b9096']]), rockMoss: tplOf([[ico(0.9, 1.25, 0.7, 1, 0, 0.3, 0), '#6f8062'], [ico(0.5, 1, 0.5, 1, 0.5, 0.55, 0.1), '#7d8f6c']]),
    log: tplOf([[new THREE.CylinderGeometry(0.32, 0.36, 4.4, 6).rotateZ(Math.PI / 2).translate(0, 0.3, 0), '#6b4a2b'], [new THREE.CylinderGeometry(0.2, 0.2, 4.45, 5).rotateZ(Math.PI / 2).translate(0, 0.3, 0.05), '#7b5a38']]),
    stump: tplOf([[cyl(0.45, 0.55, 0.6, 6, 0), '#6b4a2b'], [cyl(0.3, 0.3, 0.64, 6, 0), '#b08a5a']]),
    mushroom: tplOf([[cyl(0.05, 0.07, 0.3, 4, 0), '#efe7d6'], [cone(0.22, 0.17, 6, 0.27), '#d8382e']]),
    tuft: tplOf([[cone(0.32, 0.85, 3, 0), '#5aa843']]), tuft2: tplOf([[cone(0.3, 0.7, 3, 0), '#79b84a']]),
    flowers: ['#f4f4f4', '#f2d024', '#e85d9a', '#a76ee0', '#ff9a3c'].map((c) => tplOf([[cone(0.13, 0.42, 3, 0), c]])),
    firefly: tplOf([[new THREE.TetrahedronGeometry(0.09), '#eaff8a']], false),
  };
  return T;
}

export const forestTemplates = templates; // (dev/tests: triangle budget per template)
const DIRT = ['#8d6c49', '#876745', '#947350'].map(pack), RUT = pack('#6a4e33'), MID = pack('#7e7447'), EDGE = pack('#6f7a43');
const GRASS = ['#4a8a38', '#437f33', '#51923d'].map(pack);
// lateral strip bounds across the road (right = +), left to right, with a colour source per strip
const STRIP = [-6.9, -5.7, -3.2, -2.1, -0.9, 0.9, 2.1, 3.2, 5.7, 6.9];

export const forest = {
  halfWidth: 5.8, barrier: 11, gripMul: 0.82, dirt: true, fogFar: 230, extent: 45, cap: 88000, windows: false,
  ground: 0x3b6a33, groundPatches: 0.07,
  gen: { straight: [90, 260], minBend: 70, bendVar: 60, rmin: 55, bendA: [0.2, 0.7], zigA: [0.45, 0.75], zigChance: 0.35 },
  tod: { force: null, over: { fogN: 14, fogF: 230 } },
  setup(ctx) {
    const tr = ctx.track, { px, pz, tx, tz } = tr, TP = templates();
    const P = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
    function at(sf) { // centerline at a fractional sample index
      const i = Math.floor(sf), f = sf - i, a = i & MASK, b = (i + 1) & MASK;
      P.x = px[a] + (px[b] - px[a]) * f; P.z = pz[a] + (pz[b] - pz[a]) * f;
      let X = tx[a] + (tx[b] - tx[a]) * f, Z = tz[a] + (tz[b] - tz[a]) * f; const l = Math.hypot(X, Z) || 1;
      P.tx = X / l; P.tz = Z / l; P.nx = -P.tz; P.nz = P.tx;
    }
    // is (x,z) at least d metres from the road, looking at the ~60 m around sample sf (keeps trees off the inside of tight bends)
    const clearOf = (sf, x, z, d) => {
      const i0 = Math.floor(sf) - 30;
      for (let j = 0; j <= 60; j += 2) { const a = (i0 + j) & MASK, dx = x - px[a], dz = z - pz[a]; if (dx * dx + dz * dz < d * d) return false; }
      return true;
    };

    return {
      build(w, c, ph) {
        const R = mulberry(ctx.seedOf() ^ Math.imul(c + 1, 0x9e3779b1) ^ Math.imul(ph + 1, 0x85ebca6b));
        const s0 = c * CH, seed = ctx.seedOf() & 0xffff;
        // ----- road: dirt strips with ruts, ragged grassy edge, grass verge -----
        if (ph === 0) for (let i = s0; i < s0 + CH; i++) {
          const a = i & MASK, b = (i + 1) & MASK;
          const ax = px[a], az = pz[a], bx = px[b], bz = pz[b];
          const nax = -tz[a], naz = tx[a], nbx = -tz[b], nbz = tx[b];
          const quad = (l0, l1, y, col) => w.quad(ax + nax * l0, y, az + naz * l0, ax + nax * l1, y, az + naz * l1, bx + nbx * l1, y, bz + nbz * l1, bx + nbx * l0, y, bz + nbz * l0, 0, 1, 0, col);
          for (let j = 0; j < 9; j++) {
            const nz = 0.9 + 0.2 * h01(i + seed, j);
            let col;
            if (j === 0 || j === 8) col = mixc(DIRT[0], EDGE, 0.55 + 0.4 * h01(i, j + 40));
            else if (j === 2 || j === 6) col = RUT;
            else if (j === 4) col = mixc(DIRT[1], MID, 0.5 + 0.5 * h01(i >> 1, 9));
            else col = DIRT[(i + j) % 3];
            quad(STRIP[j], STRIP[j + 1], 0.045, shade(col, nz));
          }
          for (const sd of [-1, 1]) { // verge: two grass strips fading towards the ground colour
            const e = sd * 6.9, m = sd * 9.6, o = sd * 14;
            const g = GRASS[(h01(i >> 1, sd * 5) * 3) | 0], f = 0.86 + 0.28 * h01(i, sd + 7);
            quad(e, m, 0.03, shade(g, f));
            quad(m, o, 0.02, shade(mixc(g, GRASS[1], 0.5), f * 0.9));
          }
        }
        // dappled light: darker patches of tree shadow on the road
        if (ph === 0) for (let n = 0; n < 12; n++) {
          at(s0 + R() * CH);
          const l = (R() - 0.5) * 9, r = 1.2 + R() * 2.2, l2 = l + r * (0.6 + R()), a = 1 + R() * 3.5, y = 0.052;
          const x0 = P.x + P.nx * l, z0 = P.z + P.nz * l, x1 = P.x + P.nx * l2, z1 = P.z + P.nz * l2;
          w.quad(x0, y, z0, x1, y, z1, x1 + P.tx * a, y, z1 + P.tz * a, x0 + P.tx * a * 0.7, y, z0 + P.tz * a * 0.7, 0, 1, 0, shade(DIRT[0], 0.72));
        }

        // ----- vegetation, both sides -----
        if (ph > 0) {
          const side = ph % 2 ? -1 : 1;
          const put = (tpl, sf, lat, sc, tint, g = 0, sy = 1) => {
            at(sf);
            w.bake(tpl, P.x + P.nx * lat * side, 0, P.z + P.nz * lat * side, R() * 6.2832, sc, sc * sy, sc, tint, g);
          };
          // forest wall: denser close to the road, no trunk inside the camera corridor (< 12.5 m)
          if (ph <= 2) for (let n = 0; n < 95; n++) {
            const sf = s0 + R() * CH, lat = 12.5 + Math.pow(R(), 1.5) * 32;
            at(sf);
            const x = P.x + P.nx * lat * side, z = P.z + P.nz * lat * side;
            if (!clearOf(sf, x, z, 11)) continue;
            const r = R(), near = lat < 17;
            let tpl, sc;
            if (near) { tpl = r < 0.4 ? TP.oak : r < 0.7 ? TP.birch : r < 0.9 ? TP.pine : TP.oakGold; sc = 0.6 + R() * 0.3; }
            else { tpl = r < 0.26 ? TP.pine : r < 0.38 ? TP.pine2 : r < 0.62 ? TP.spruce : r < 0.82 ? TP.oak : r < 0.9 ? TP.birch : r < 0.94 ? TP.oakGold : TP.pine; sc = 0.75 + R() * 0.8; }
            w.bake(tpl, x, 0, z, R() * 6.2832, sc, sc * (0.9 + R() * 0.3), sc, 0.82 + R() * 0.36);
          }
          // undergrowth and ground cover on the verge and between the trunks
          if (ph > 2) {
          for (let n = 0; n < 48; n++) put(R() < 0.25 ? TP.bushFlower : TP.bush, s0 + R() * CH, 8 + R() * 10, 0.7 + R() * 0.7, 0.85 + R() * 0.3);
          for (let n = 0; n < 55; n++) put(R() < 0.5 ? TP.fern : TP.fern2, s0 + R() * CH, 7.4 + R() * 9, 0.8 + R() * 0.8, 0.85 + R() * 0.3);
          for (let n = 0; n < 170; n++) put(TP.flowers[(R() * 5) | 0], s0 + R() * CH, 7.2 + Math.pow(R(), 1.3) * 7, 0.8 + R() * 0.6, 1);
          for (let n = 0; n < 200; n++) put(R() < 0.5 ? TP.tuft : TP.tuft2, s0 + R() * CH, 6.9 + R() * 9, 0.7 + R() * 0.9, 0.85 + R() * 0.3, 0, 0.8 + R() * 0.8);
          for (let n = 0; n < 6; n++) put(R() < 0.6 ? TP.rock : TP.rockMoss, s0 + R() * CH, 7.5 + R() * 14, 0.5 + R() * 1.1, 0.85 + R() * 0.3);
          if (R() < 0.7) put(TP.log, s0 + R() * CH, 8 + R() * 6, 0.9 + R() * 0.4, 1);
          if (R() < 0.4) put(TP.stump, s0 + R() * CH, 8 + R() * 8, 0.9 + R() * 0.5, 1);
          for (let n = 0; n < 5; n++) put(TP.mushroom, s0 + R() * CH, 7.5 + R() * 8, 0.8 + R() * 0.5, 1);
          for (let n = 0; n < 7; n++) { at(s0 + R() * CH); const lat = 7 + R() * 12; w.bake(TP.firefly, P.x + P.nx * lat * side, 0.7 + R() * 3, P.z + P.nz * lat * side, R() * 6, 1.4, 1.4, 1.4, 1, 1); }
          }
        }
        return ph < 4;
      },
    };
  },
};
