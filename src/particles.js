// Pooled particles on InstancedMesh (one draw call per shape), plus dust/smoke and trails.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box } from './carModel.js';

class Pool {
  constructor(geo, max, scene) {
    this.max = max; this.count = 0;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    // struct of arrays: x y z vx vy vz life maxLife s0 s1 r0 g0 b0 r1 g1 b1 grav drag rot spin
    this.d = new Float32Array(max * 20);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav = 0, drag = 0, rot = 0, spin = 0) {
    if (this.count >= this.max) return;
    const o = this.count++ * 20, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    d[o + 6] = life; d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1;
    d[o + 10] = c0.r; d[o + 11] = c0.g; d[o + 12] = c0.b; d[o + 13] = c1.r; d[o + 14] = c1.g; d[o + 15] = c1.b;
    d[o + 16] = grav; d[o + 17] = drag; d[o + 18] = rot; d[o + 19] = spin;
  }
  update(dt) {
    const d = this.d, m = this.mesh.instanceMatrix.array, c = this.mesh.instanceColor.array;
    for (let i = 0; i < this.count; ) {
      const o = i * 20;
      d[o + 6] -= dt;
      if (d[o + 6] <= 0) { // swap-remove
        const last = --this.count * 20;
        if (last !== o) d.copyWithin(o, last, last + 20);
        continue;
      }
      const k = Math.exp(-d[o + 17] * dt);
      d[o + 3] *= k; d[o + 5] *= k; d[o + 4] = d[o + 4] * k - d[o + 16] * dt;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      d[o + 18] += d[o + 19] * dt;
      const f = 1 - d[o + 6] / d[o + 7];
      const s = d[o + 8] + (d[o + 9] - d[o + 8]) * f;
      const cs = Math.cos(d[o + 18]) * s, sn = Math.sin(d[o + 18]) * s;
      const mo = i * 16;
      m[mo] = cs; m[mo + 1] = 0; m[mo + 2] = -sn; m[mo + 3] = 0;
      m[mo + 4] = 0; m[mo + 5] = s; m[mo + 6] = 0; m[mo + 7] = 0;
      m[mo + 8] = sn; m[mo + 9] = 0; m[mo + 10] = cs; m[mo + 11] = 0;
      m[mo + 12] = d[o]; m[mo + 13] = d[o + 1]; m[mo + 14] = d[o + 2]; m[mo + 15] = 1;
      const co = i * 3;
      c[co] = d[o + 10] + (d[o + 13] - d[o + 10]) * f;
      c[co + 1] = d[o + 11] + (d[o + 14] - d[o + 11]) * f;
      c[co + 2] = d[o + 12] + (d[o + 15] - d[o + 12]) * f;
      i++;
    }
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.count = 0; this.mesh.count = 0; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}

function heartGeometry() {
  const rows = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
  const parts = [];
  rows.forEach((r, z) => [...r].forEach((ch, x) => { if (ch === 'X') parts.push(box(0.16, 0.16, 0.16, (x - 3) * 0.16, 0, (2.5 - z) * 0.16, '#ffffff')); }));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

export const TRAILS = ['none', 'fire', 'rainbow', 'sparkles', 'neon', 'ice', 'electric', 'bubbles', 'hearts'];

const col = (h) => new THREE.Color(h);
const K = {
  dust0: col('#b59a6a'), dust1: col('#8a7a5a'), smoke0: col('#d8d8d8'), smoke1: col('#9a9a9a'),
  spark0: col('#fff2a0'), spark1: col('#ff8a00'),
  fire0: col('#fff27a'), fire1: col('#c81e00'), fireMid: col('#ff8c1a'),
  white: col('#ffffff'), yellow: col('#ffe95a'), cyan: col('#25f2ff'), magenta: col('#ff2bd6'),
  ice0: col('#d9f6ff'), ice1: col('#6ec8ff'), elec0: col('#ffffff'), elec1: col('#4aa8ff'), elecY: col('#fff35a'),
  bub0: col('#bfe9ff'), bub1: col('#e9f9ff'), pink: col('#ff6fb5'), red: col('#ff2d55'),
};
const tmpC = new THREE.Color();

export function createParticles(scene, limits, S = 1) { // S = trail size multiplier
  const pools = {
    cube: new Pool(box(1, 1, 1, 0, 0, 0, '#ffffff'), limits.cube, scene),
    oct: new Pool(new THREE.OctahedronGeometry(0.7, 0), limits.oct, scene),
    ico: new Pool(new THREE.IcosahedronGeometry(0.6, 0), limits.ico, scene),
    heart: new Pool(heartGeometry(), limits.heart, scene),
  };
  const R = Math.random;
  let time = 0, emitAcc = 0;

  // Trail emitters: (x,y,z) = rear of car, (fx,fz) = forward dir, yaw, lane offsets via (rx,rz)
  const TRAIL_FN = {
    fire(x, y, z, fx, fz, rx, rz) {
      pools.cube.spawn(x + (R() - 0.5) * 0.8 * rx, y + R() * 0.3, z + (R() - 0.5) * 0.8 * rz,
        -fx * 2 + (R() - 0.5), 2 + R() * 2.5, -fz * 2 + (R() - 0.5), 0.45 + R() * 0.25, 0.7 * S, 0.1,
        R() < 0.5 ? K.fire0 : K.fireMid, K.fire1, -1.5, 1.5, R() * 6, 3);
    },
    rainbow(x, y, z, fx, fz, rx, rz) {
      tmpC.setHSL((time * 0.6) % 1, 1, 0.55);
      for (const s of [-0.45, 0.45]) pools.cube.spawn(x + rx * s * S, y, z + rz * s * S, 0, 0, 0, 1.3, 0.5 * S, 0.35 * S, tmpC, tmpC);
    },
    sparkles(x, y, z) {
      pools.oct.spawn(x + (R() - 0.5) * 1.6, y + R() * 0.8, z + (R() - 0.5) * 1.6, (R() - 0.5) * 2, 1 + R() * 2, (R() - 0.5) * 2,
        0.5 + R() * 0.5, 0.45 * S, 0, R() < 0.5 ? K.white : K.yellow, K.yellow, 2, 1, R() * 6, 8);
    },
    neon(x, y, z, fx, fz, rx, rz) {
      pools.cube.spawn(x + rx * 0.8, y, z + rz * 0.8, 0, 0, 0, 1.1, 0.35 * S, 0.25 * S, K.cyan, K.cyan);
      pools.cube.spawn(x - rx * 0.8, y, z - rz * 0.8, 0, 0, 0, 1.1, 0.35 * S, 0.25 * S, K.magenta, K.magenta);
    },
    ice(x, y, z, fx, fz, rx, rz) {
      pools.cube.spawn(x + (R() - 0.5) * rx * 1.4, y + 0.2, z + (R() - 0.5) * rz * 1.4, (R() - 0.5), 0.5 + R(), (R() - 0.5),
        0.9 + R() * 0.4, 0.45 * S, 0.08, K.ice0, K.ice1, 2.5, 1, R() * 6, 2);
    },
    electric(x, y, z, fx, fz, rx, rz) {
      const off = (R() - 0.5) * 2.4;
      pools.cube.spawn(x + rx * off, y + R() * 0.8, z + rz * off, (R() - 0.5) * 6, R() * 3, (R() - 0.5) * 6,
        0.12 + R() * 0.18, 0.32 * S, 0.15 * S, R() < 0.3 ? K.elecY : K.elec0, K.elec1, 0, 0, 0, 0);
    },
    bubbles(x, y, z) {
      pools.ico.spawn(x + (R() - 0.5) * 1.2, y + 0.3, z + (R() - 0.5) * 1.2, (R() - 0.5) * 0.6, 0.8 + R() * 0.6, (R() - 0.5) * 0.6,
        1.4 + R() * 0.6, 0.2 * S, 0.65 * S, K.bub0, K.bub1, -0.2, 0.5, R() * 6, 1);
    },
    hearts(x, y, z, fx, fz, rx, rz, yaw) {
      pools.heart.spawn(x + (R() - 0.5) * 1.2, y + 0.3, z + (R() - 0.5) * 1.2, (R() - 0.5) * 0.8, 1.2 + R(), (R() - 0.5) * 0.8,
        1.1 + R() * 0.4, 1.1 * S, 0.4 * S, K.pink, K.red, -0.3, 0.6, yaw, 0);
    },
  };
  // particles per second = base + perMeter * speed (keeps trails continuous at any speed)
  const RATE = { fire: [50, 0.8], rainbow: [20, 1.2], sparkles: [30, 0.5], neon: [20, 1.1], ice: [35, 0.6], electric: [60, 0.8], bubbles: [16, 0.25], hearts: [10, 0.2] };

  return {
    pools,
    trail(id, dt, x, y, z, yaw, speed) {
      if (id === 'none' || speed < 2) { emitAcc = 0; return; }
      emitAcc += dt * (RATE[id][0] + RATE[id][1] * speed);
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
      for (; emitAcc >= 1; emitAcc--) TRAIL_FN[id](x, y, z, fx, fz, rx, rz, yaw);
    },
    dust(x, z, speed) {
      pools.cube.spawn(x + (R() - 0.5), 0.2, z + (R() - 0.5), (R() - 0.5) * 3, 1 + R() * 2 + speed * 0.03, (R() - 0.5) * 3,
        0.6 + R() * 0.5, 0.5, 1.4, K.dust0, K.dust1, 2, 1.5, R() * 6, 2);
    },
    smoke(x, z) {
      pools.cube.spawn(x + (R() - 0.5) * 0.4, 0.3, z + (R() - 0.5) * 0.4, (R() - 0.5) * 1.5, 0.8 + R(), (R() - 0.5) * 1.5,
        0.7 + R() * 0.5, 0.4, 1.6, K.smoke0, K.smoke1, -0.5, 1.2, R() * 6, 1.5);
    },
    sparks(x, z) {
      for (let i = 0; i < 10; i++) pools.cube.spawn(x, 0.5, z, (R() - 0.5) * 12, 2 + R() * 4, (R() - 0.5) * 12, 0.3 + R() * 0.3, 0.25, 0.05, K.spark0, K.spark1, 12, 0.5, 0, 0);
    },
    update(dt) { time += dt; for (const k in pools) pools[k].update(dt); },
    total() { let s = 0; for (const k in pools) s += pools[k].count; return s; },
    clear() { for (const k in pools) pools[k].clear(); },
    dispose() { for (const k in pools) pools[k].dispose(); },
  };
}
