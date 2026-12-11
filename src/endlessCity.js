// "Night City": a street of houses, shops and apartment blocks forming a continuous wall on both sides.
// Always night. Lit windows are drawn procedurally in the world material (window grid from aData), neon signs and lamp heads
// are glow vertices. Street lamps: a baked warm pool on the asphalt/sidewalk for every lamp + 3 recycled PointLights that follow the
// nearest lamps, so the car and the facades really get lit while passing underneath.
import * as THREE from 'three';
import { CH, SAMPLE, MASK, mulberry, pack, shade, mixc, h01 } from './endless.js';

const ASPHALT = pack('#2d2f37'), LINE = pack('#c9ccd2'), YELLOW = pack('#d6b53a'), CURB = pack('#9094a0'), CURBF = pack('#5c5f69'), WALK = pack('#5a5d6a'), POOL = pack('#9a7340');
const POLE = pack('#2a2d36'), LAMP = pack('#fff0c8');
const WALLS = ['#7a5d55', '#6d717c', '#4f5a7a', '#857a68', '#4d7478', '#6a5370', '#5a4a45', '#46506e', '#8a6f52'].map(pack);
const ROOFS = ['#6a3a30', '#3d4352', '#55404a', '#4a3a32'].map(pack);
const NEON = ['#ff3fa4', '#27e0ff', '#ffb02e', '#7dff6a', '#a77bff', '#ff5a3c'].map(pack);
const ROOFTOP = pack('#555964');

const LAMP_EVERY = 20, LAMP_AT = 14;   // lamp k stands at sample 20k + 14 (every 40 m), alternating sides
const FRONT = 10.6;                    // building facades start here (barrier at 10.4)
const SIGMA2 = 2 * 7 * 7;

export const city = {
  halfWidth: 9.6, barrier: 10.4, gripMul: 1, dirt: false, fogFar: 300, extent: 40, cap: 20000, windows: true,
  ground: 0x14151b,
  gen: { straight: [110, 300], minBend: 90, bendVar: 60, rmin: 90, bendA: [0.14, 0.45], zigA: [0.25, 0.42], zigChance: 0.2 },
  tod: { force: 'night', over: { top: 0x070a1e, hor: 0x2d2250, hemiS: 0x8fa0f0, hemiG: 0x2b2840, hemiI: 1.45, sunC: 0xb8c4ff, sunI: 1.1, fogN: 50, fogF: 300, diskEl: 14, az: -18 } },
  setup(ctx) {
    const tr = ctx.track, { px, pz, tx, tz, k } = tr, scene = ctx.scene;
    const P = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
    function at(sf) {
      const i = Math.floor(sf), f = sf - i, a = i & MASK, b = (i + 1) & MASK;
      P.x = px[a] + (px[b] - px[a]) * f; P.z = pz[a] + (pz[b] - pz[a]) * f;
      const X = tx[a] + (tx[b] - tx[a]) * f, Z = tz[a] + (tz[b] - tz[a]) * f, l = Math.hypot(X, Z) || 1;
      P.tx = X / l; P.tz = Z / l; P.nx = -P.tz; P.nz = P.tx;
    }
    const sideOf = (kk) => (kk & 1 ? 1 : -1);

    // the three real lights: lamp k is always served by light k % 3, so nothing pops when the window slides
    const lights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffd29a, 0, 34, 2); l.position.set(0, -50, 0); scene.add(l); return l; });
    let lastK = -99;

    const LAMPS = new Float32Array(24);
    return {
      update(dt, car) {
        if (!car) return;
        const kc = Math.floor((car.idx - LAMP_AT) / LAMP_EVERY);
        if (kc === lastK) return;
        lastK = kc;
        for (let t = 0; t < 3; t++) {
          const kk = kc + t, L = lights[((kk % 3) + 3) % 3];
          if (kk < 0) { L.intensity = 0; continue; }
          const i = kk * LAMP_EVERY + LAMP_AT, a = i & MASK, sd = sideOf(kk);
          L.position.set(px[a] - tz[a] * sd * 5.8, 7.4, pz[a] + tx[a] * sd * 5.8);
          L.intensity = 320;
        }
      },
      reset() { lastK = -99; },
      build(w, c) {
        const R = mulberry(ctx.seedOf() ^ Math.imul(c + 1, 0x85ebca6b));
        const s0 = c * CH;
        // lamps whose pool can touch this chunk (sigma 7 m -> ~14 m reach)
        let nl = 0;
        for (let kk = Math.ceil((s0 - 10 - LAMP_AT) / LAMP_EVERY); kk <= Math.floor((s0 + CH + 10 - LAMP_AT) / LAMP_EVERY); kk++) {
          const i = kk * LAMP_EVERY + LAMP_AT; if (i < 0) continue;
          const a = i & MASK, sd = sideOf(kk);
          LAMPS[nl * 2] = px[a] - tz[a] * sd * 4.8; LAMPS[nl * 2 + 1] = pz[a] + tx[a] * sd * 4.8; nl++;
        }
        const pool = (x, z) => {
          let f = 0;
          for (let l = 0; l < nl; l++) { const dx = x - LAMPS[l * 2], dz = z - LAMPS[l * 2 + 1]; f += Math.exp(-(dx * dx + dz * dz) / SIGMA2); }
          return f > 1 ? 1 : f;
        };

        // ----- road, curbs, sidewalks (strips with the lamp pools baked into colour + glow) -----
        const RB = [-6.5, -5.9, -5.65, -2.8, -0.12, 0.12, 2.8, 5.65, 5.9, 6.5];
        for (let i = s0; i < s0 + CH; i++) {
          const a = i & MASK, b = (i + 1) & MASK;
          const ax = px[a], az = pz[a], bx = px[b], bz = pz[b], nax = -tz[a], naz = tx[a], nbx = -tz[b], nbz = tx[b];
          const strip = (l0, l1, y, base, amt = 0.7) => {
            const x0 = ax + nax * l0, z0 = az + naz * l0, x1 = ax + nax * l1, z1 = az + naz * l1;
            const x2 = bx + nbx * l1, z2 = bz + nbz * l1, x3 = bx + nbx * l0, z3 = bz + nbz * l0;
            const f0 = pool(x0, z0), f1 = pool(x1, z1), f2 = pool(x2, z2), f3 = pool(x3, z3);
            w.quadV(x0, y, z0, x1, y, z1, x2, y, z2, x3, y, z3, mixc(base, POOL, f0 * amt), mixc(base, POOL, f1 * amt), mixc(base, POOL, f2 * amt), mixc(base, POOL, f3 * amt), f0 * 0.62, f1 * 0.62, f2 * 0.62, f3 * 0.62);
          };
          for (let j = 0; j < 9; j++) {
            let base = shade(ASPHALT, 0.9 + 0.2 * h01(i, j));
            if (j === 1 || j === 7) base = LINE;
            else if (j === 4) base = i % 6 < 3 ? YELLOW : base;
            strip(RB[j], RB[j + 1], 0.03, base, j === 1 || j === 7 || (j === 4 && i % 6 < 3) ? 0.35 : 0.7);
          }
          const tile = (i >> 1) & 1 ? 0.92 : 1.02;
          for (const sd of [-1, 1]) {
            // curb face (towards the road), curb top, two sidewalk strips
            w.quad(ax + nax * 6.5 * sd, 0.03, az + naz * 6.5 * sd, bx + nbx * 6.5 * sd, 0.03, bz + nbz * 6.5 * sd, bx + nbx * 6.5 * sd, 0.17, bz + nbz * 6.5 * sd, ax + nax * 6.5 * sd, 0.17, az + naz * 6.5 * sd, -nax * sd, 0, -naz * sd, CURBF);
            strip(6.5 * sd, 6.95 * sd, 0.17, CURB, 0.5);
            strip(6.95 * sd, 8.6 * sd, 0.17, shade(WALK, tile), 0.8);
            strip(8.6 * sd, 10.7 * sd, 0.17, shade(WALK, tile * 0.96), 0.8);
          }
        }
        // zebra crossing every third chunk
        if (c % 3 === 1) {
          for (let m = 0; m < 10; m++) {
            const l0 = -5.4 + m * 1.2, l1 = l0 + 0.6, i = s0 + 24, a = i & MASK, b = (i + 3) & MASK;
            w.quad(px[a] - tz[a] * l0, 0.05, pz[a] + tx[a] * l0, px[a] - tz[a] * l1, 0.05, pz[a] + tx[a] * l1, px[b] - tz[b] * l1, 0.05, pz[b] + tx[b] * l1, px[b] - tz[b] * l0, 0.05, pz[b] + tx[b] * l0, 0, 1, 0, shade(LINE, 0.85));
          }
        }

        // ----- street lamps (this chunk owns the lamps standing inside it) -----
        for (let kk = Math.ceil((s0 - LAMP_AT) / LAMP_EVERY); kk <= Math.floor((s0 + CH - 1 - LAMP_AT) / LAMP_EVERY); kk++) {
          const i = kk * LAMP_EVERY + LAMP_AT; if (i < 0) continue;
          const a = i & MASK, sd = sideOf(kk), T = tx[a], Z = tz[a], nx = -Z, nz = T;
          w.box(px[a] + nx * sd * 9.4, pz[a] + nz * sd * 9.4, T, Z, 0.14, 0.14, 0.17, 7.8, POLE, 0, 0, 31);
          w.box(px[a] + nx * sd * 7.5, pz[a] + nz * sd * 7.5, nx, nz, 1.95, 0.07, 7.75, 0.15, POLE, 0, 0, 31);
          w.box(px[a] + nx * sd * 5.8, pz[a] + nz * sd * 5.8, nx, nz, 0.55, 0.3, 7.45, 0.3, LAMP, 1, 0, 31, LAMP);
        }

        // ----- building rows -----
        const total = CH * SAMPLE;
        for (const side of [-1, 1]) {
          const faces = 31; // all faces: the menu camera orbits outside the street and would see hollow backs
          let m = 0, bn = 0;
          while (m < total - 0.01) {
            const r = R(), kind = r < 0.22 ? 0 : r < 0.45 ? 1 : r < 0.62 ? 3 : r < 0.96 ? 2 : 4; // house, shop, warehouse, apartment, tower
            let wd, D, h;
            if (kind === 0) { wd = 8 + R() * 4; D = 11 + R() * 4; h = 5 + R() * 3; }
            else if (kind === 1) { wd = 9 + R() * 7; D = 14 + R() * 6; h = 7 + R() * 5; }
            else if (kind === 3) { wd = 16 + R() * 10; D = 14 + R() * 6; h = 5 + R() * 2.5; }
            else if (kind === 2) { wd = 12 + R() * 8; D = 15 + R() * 8; h = 11 + R() * 9; }
            else { wd = 14 + R() * 8; D = 16 + R() * 6; h = 26 + R() * 22; }
            if (total - m - wd < 5) wd = total - m;
            wd = Math.min(wd, total - m);
            const sm = s0 + (m + wd / 2) / SAMPLE;
            at(sm);
            const kk = k[Math.round(sm) & MASK], F = FRONT + R() * 1.0;
            const fw = Math.min(1.6, Math.max(0.6, 1 + kk * side * F)); // outer side of a bend is longer
            const bw = wd * fw + 0.9;
            const cx = P.x + P.nx * side * (F + D / 2), cz = P.z + P.nz * side * (F + D / 2);
            const wall = WALLS[(R() * WALLS.length) | 0], f = 0.85 + R() * 0.3;
            bn++;
            const win = (kind === 0 ? 1000 : kind === 1 || kind === 3 ? 2000 : 3000) + 1 + ((bn * 37 + c * 101 + (side > 0 ? 13 : 0)) % 900);
            if (kind === 0) {
              w.box(cx, cz, P.tx, P.tz, bw / 2, D / 2, 0, h, shade(wall, f), 0, win, faces & ~16);
              w.gable(cx, cz, P.tx, P.tz, bw / 2, D / 2, h, 2.2 + R() * 1.2, ROOFS[(R() * ROOFS.length) | 0], shade(wall, f * 0.9));
            } else {
              w.box(cx, cz, P.tx, P.tz, bw / 2, D / 2, 0, h, shade(wall, f), 0, win, faces, ROOFTOP);
            }
            // neon signs over shop fronts, blade signs over the pavement
            if (kind === 1 || kind === 3 || (kind === 2 && R() < 0.5)) {
              const neon = NEON[(R() * NEON.length) | 0], off = (R() - 0.5) * wd * 0.4;
              w.box(P.x + P.nx * side * (F - 0.2) + P.tx * off, P.z + P.nz * side * (F - 0.2) + P.tz * off, P.tx, P.tz, 1.2 + R() * 1.6, 0.18, 3.3 + R() * 0.3, 0.7, neon, 1, 0, 31, neon);
              if (R() < 0.3) w.box(P.x + P.nx * side * (F - 0.6) - P.tx * off, P.z + P.nz * side * (F - 0.6) - P.tz * off, P.tx, P.tz, 0.1, 0.5, 4.6, 1.7, NEON[(R() * NEON.length) | 0], 1, 0, 31, NEON[0]);
            }
            if (kind === 4) { // tower: glowing crown + red-tipped mast
              const neon = NEON[(R() * NEON.length) | 0];
              w.box(P.x + P.nx * side * (F - 0.05), P.z + P.nz * side * (F - 0.05), P.tx, P.tz, bw * 0.46, 0.12, h - 1.6, 0.35, neon, 1, 0, 31, neon);
              w.box(cx, cz, P.tx, P.tz, 0.1, 0.1, h, 7, ROOFTOP, 0, 0, 31);
              w.box(cx, cz, P.tx, P.tz, 0.2, 0.2, h + 7, 0.4, NEON[5], 1, 0, 31, NEON[5]);
            } else if (kind !== 0 && R() < 0.6) {
              w.box(cx + P.tx * (R() - 0.5) * bw * 0.5, cz + P.tz * (R() - 0.5) * bw * 0.5, P.tx, P.tz, 1 + R(), 0.9 + R() * 0.6, h, 1 + R() * 1.4, ROOFTOP, 0, 0, 31);
            }
            m += wd;
          }
        }
        return false; // single phase
      },
    };
  },
};
