// Drift mode: scoring, clipping zones, session rules (time limit / unlimited / target score) and the score popups.
//
// A drift starts when the body slip angle passes START_DEG at speed and ends after it stays under END_DEG for a moment.
// While it lasts it earns points per second from angle x speed (x clip zone bonus, / grass). When it ends it is judged:
//   duration     longer drifts multiply more (up to x1.5 at 6 s)
//   smoothness   steady angle (low std deviation of the slip angle) x0.7..x1.2
//   line         time spent inside the clipping zones (glowing strips at the outside of the corners) up to x1.6
//   combo        drifts linked within LINK s chain a combo (x0.25 each, direction changes count double), max x5
//   penalties    wall contact halves the drift (hard hit = drift lost + combo reset), spinning out loses it
// The judged score pops out of the car as a number that floats up and fades (DOM, projected from the car's 3D position).
import * as THREE from 'three';
import { TRACK } from './config.js';
import './drift.css';

const D2R = Math.PI / 180;
export const DRIFT_RULES = {
  START_DEG: 12, END_DEG: 7, END_HOLD: 0.35, MIN_SPEED: 8, MIN_TIME: 0.6,
  RATE: 220, LINK: 2.0, COMBO_STEP: 0.25, COMBO_MAX: 16, SPIN_DEG: 100,
  HIT_SOFT: 1.5, HIT_HARD: 6,
};

// clipping zones: the outside of every real corner (|curvature| > 1/130 over >= 12 samples), middle 70% of it
export function clipZones(track) {
  const { n, k } = track, out = [], R = DRIFT_RULES;
  const hw = track.halfWidth ?? TRACK.HALF_WIDTH;
  let i = 0;
  // start the scan on a straight so no corner is split across the wrap
  let s0 = 0;
  while (s0 < n && Math.abs(k[s0]) > 1 / 130) s0++;
  while (i < n) {
    const a = (s0 + i) % n;
    if (Math.abs(k[a]) <= 1 / 130) { i++; continue; }
    const sign = Math.sign(k[a]);
    let j = i;
    while (j < n && Math.abs(k[(s0 + j) % n]) > 1 / 130 && Math.sign(k[(s0 + j) % n]) === sign) j++;
    if (j - i >= 12) {
      const len = j - i, from = i + Math.floor(len * 0.15), to = j - Math.floor(len * 0.15);
      // k > 0 = left turn -> outside is the right (+d)
      out.push({ from: (s0 + from) % n, len: to - from, side: sign > 0 ? 1 : -1, off: (sign > 0 ? 1 : -1) * (hw - 2.2) });
    }
    i = j;
  }
  void R;
  return out;
}

function zoneMesh(track, zones) {
  const pos = [], col = [];
  const c1 = new THREE.Color('#ff3fd2'), c2 = new THREE.Color('#2de2e6');
  for (const z of zones) {
    for (let s = 0; s < z.len; s += 1) {
      const i = (z.from + s) % track.n, j = (z.from + s + 1) % track.n;
      const nx0 = -track.tz[i], nz0 = track.tx[i], nx1 = -track.tz[j], nz1 = track.tx[j];
      const o0 = z.off - 2.2, o1 = z.off + 2.2;
      const P = (ii, nx, nz, o) => [track.px[ii] + nx * o, 0.11, track.pz[ii] + nz * o];
      const a = P(i, nx0, nz0, o0), b = P(i, nx0, nz0, o1), c = P(j, nx1, nz1, o1), d = P(j, nx1, nz1, o0);
      const cc = Math.floor(s / 3) % 2 ? c1 : c2;
      for (const p of [a, b, c, a, c, d]) { pos.push(...p); col.push(cc.r, cc.g, cc.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 1;
  return mesh;
}

// session: { id, kind: 'time'|'free'|'target', value }
export function createDrift(track, scene, session) {
  const R = DRIFT_RULES;
  const zones = clipZones(track);
  const inZone = new Int16Array(track.n).fill(-1);
  zones.forEach((z, zi) => { for (let s = 0; s < z.len; s++) inZone[(z.from + s) % track.n] = zi; });
  const mesh = zoneMesh(track, zones);
  scene.add(mesh);

  const S = {
    session, zones,
    total: 0, time: 0, combo: 0, maxCombo: 0, drifts: 0, bestDrift: 0, done: false, doneTime: null,
    linkLeft: 0, lastDir: 0,
    cur: null,            // drift in progress
    events: [],           // { type: 'drift', score, grade, tags[], x, z } | { type: 'fail', reason, x, z }
    get mult() { return 1 + Math.min(R.COMBO_MAX, S.combo) * R.COMBO_STEP; },
    get timeLeft() { return session.kind === 'time' ? Math.max(0, session.value - S.time) : null; },
    // live estimate of the current drift (shown in the HUD while sliding)
    get live() { return S.cur ? Math.round(S.cur.raw * S.mult) : 0; },
  };

  function reset() {
    S.total = 0; S.time = 0; S.combo = 0; S.maxCombo = 0; S.drifts = 0; S.bestDrift = 0; S.done = false; S.doneTime = null;
    S.linkLeft = 0; S.lastDir = 0; S.cur = null; S.events.length = 0;
  }

  function begin(car, dir) {
    const linked = S.linkLeft > 0;
    if (linked) S.combo += S.lastDir && dir !== S.lastDir ? 2 : 1; else S.combo = 0;
    S.maxCombo = Math.max(S.maxCombo, S.combo);
    S.cur = { t: 0, raw: 0, sum: 0, sum2: 0, n: 0, clip: 0, angSum: 0, low: 0, dir, hit: 0, grass: 0, transition: linked && S.lastDir && dir !== S.lastDir, clipShown: false };
  }

  function finish(car, failReason) {
    const c = S.cur;
    S.cur = null;
    if (failReason) {
      S.combo = 0; S.linkLeft = 0; S.lastDir = 0;
      S.events.push({ type: 'fail', reason: failReason, x: car.x, z: car.z });
      return;
    }
    if (c.t < R.MIN_TIME || c.raw < 20) { S.linkLeft = R.LINK * 0.5; return; } // a wiggle: no score, link kept briefly
    const mean = c.sum / c.n, std = Math.sqrt(Math.max(0, c.sum2 / c.n - mean * mean));
    const durM = 1 + (Math.min(c.t, 6) / 6) * 0.5;
    const smooth = 1 - Math.min(1, Math.max(0, (std - 4) / 18));
    const smoothM = 0.7 + 0.5 * smooth;
    const clipF = Math.min(1, c.clip / Math.max(0.5, c.t * 0.6));
    const clipM = 1 + 0.6 * clipF;
    let score = c.raw * durM * smoothM * clipM * S.mult;
    const tags = [];
    if (c.hit > R.HIT_SOFT) { score *= 0.5; tags.push('wall'); }
    if (c.grass > 0.3 * c.t) tags.push('grass');
    if (clipF > 0.05) tags.push('clip');
    if (c.transition) tags.push('transition');
    if (smooth > 0.8 && c.t > 1.5) tags.push('smooth');
    score = Math.round(score / 10) * 10;
    const q = Math.min(1, (c.angSum / c.n) * smooth * (0.75 + 0.25 * clipF) * (c.hit > R.HIT_SOFT ? 0.5 : 1));
    const grade = q > 0.78 && c.t > 2 ? 'perfect' : q > 0.6 ? 'great' : q > 0.35 ? 'good' : 'ok';
    S.total += score; S.drifts++; S.bestDrift = Math.max(S.bestDrift, score);
    S.linkLeft = R.LINK; S.lastDir = c.dir;
    S.events.push({ type: 'drift', score, grade, tags, mult: S.mult, x: car.x, z: car.z });
  }

  function update(dt, car) {
    if (S.done) return;
    S.time += dt;
    if (S.linkLeft > 0 && !S.cur) { S.linkLeft -= dt; if (S.linkLeft <= 0) S.combo = 0; }
    const beta = car.beta || 0, ab = Math.abs(beta) / D2R, sp = car.speed;
    if (!S.cur) {
      if (ab > R.START_DEG && sp > R.MIN_SPEED && car.vf > 2) begin(car, Math.sign(beta));
    } else {
      const c = S.cur;
      c.t += dt;
      if (ab > R.SPIN_DEG || car.vf < 0.5) { finish(car, 'spin'); return; }
      if (car.hit > R.HIT_HARD) { finish(car, 'crash'); return; }
      if (car.hit > c.hit) c.hit = car.hit;
      // direction flip mid-slide = a transition: close this drift and chain the next straight away
      if (ab > R.START_DEG && Math.sign(beta) !== c.dir) { finish(car); if (!S.cur) begin(car, Math.sign(beta)); return; }
      if (ab < R.END_DEG || sp < R.MIN_SPEED * 0.75) { c.low += dt; if (c.low > R.END_HOLD) { finish(car); return; } } else c.low = 0;
      let angF = Math.min(1, Math.max(0, (ab - R.START_DEG) / (35 - R.START_DEG)));
      angF *= 1 - Math.min(0.5, Math.max(0, (ab - 65) / 30));
      const spdF = Math.min(1.5, Math.max(0.3, sp / 30));
      let rate = R.RATE * angF * spdF;
      const zi = inZone[car.idx];
      if (zi >= 0 && Math.abs(car.d - zones[zi].off) < 3.6) {
        rate *= 1.5; c.clip += dt;
        if (!c.clipShown) { c.clipShown = true; S.events.push({ type: 'clip', x: car.x, z: car.z }); }
      }
      if (car.onGrass) { rate *= 0.3; c.grass += dt; }
      c.raw += rate * dt;
      if (ab > R.START_DEG) { c.sum += ab; c.sum2 += ab * ab; c.n++; c.angSum += angF; }
    }
    if (session.kind === 'time' && S.time >= session.value) end(car);
    if (session.kind === 'target' && S.total >= session.value) end(car);
  }

  function end(car) {
    if (S.cur) finish(car);
    S.done = true; S.doneTime = S.time;
  }

  return {
    S, reset, update, end,
    dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}

// best = { score, drift, time } per track + session
export function isNewBest(session, best, S) {
  if (session.kind === 'target') return best?.time == null || S.doneTime < best.time;
  return best?.score == null || S.total > best.score;
}

// ---------- floating score popups (screen space, projected from the car) ----------
const v3 = new THREE.Vector3();
export function createPopups(root) {
  return {
    spawn(cam, x, z, html, cls) {
      v3.set(x, 2.2, z).project(cam);
      if (v3.z > 1) return;
      const el = document.createElement('div');
      el.className = 'dpop ' + (cls || '');
      el.innerHTML = html;
      el.style.left = ((v3.x * 0.5 + 0.5) * 100).toFixed(2) + '%';
      el.style.top = ((-v3.y * 0.5 + 0.5) * 100).toFixed(2) + '%';
      root.appendChild(el);
      setTimeout(() => el.remove(), 1700);
    },
    clear() { root.textContent = ''; },
  };
}
