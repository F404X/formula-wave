// Drift-mode car model: a dynamic bicycle model with real slip angles, so the rear can step out and be held
// with throttle and counter-steer. Used ONLY in drift mode (race modes keep physics.js stepCar untouched).
//
// The DRIFT profile sits on top of each car's stats: the stats are squeezed into a narrow, drift-friendly band
// (an F1 car and a muscle car both slide predictably), with lower rear grip, more steering lock, throttle-controlled
// oversteer (rear lateral grip drops with throttle), a counter-steer assist and a soft "anti-spin" past ~60°.
// Forces are per unit mass (m/s²). Axes in the car frame: u forward, v LEFT, r yaw rate (+ = left, like physics.js).
import { PHYS } from './config.js';
import { trackContact } from './physics.js';

export const DRIFT = {
  A: 1.75, B: 1.75,          // CoG to front / rear axle (m)
  K2: 2.5,                   // yaw inertia / mass (m²)
  LOCK: 0.6,                 // front wheel angle at low speed (rad)
  LOCK_FALLOFF: 0.014,       // lock / (1 + u * falloff)
  STEER_RATE: 10,            // 1/s
  FRONT_MU: 1.25, REAR_MU: 1.05, // axle grip vs the car's normalized grip
  PEAK_F: 0.17, PEAK_R: 0.12,    // slip angle of peak force (rad)
  SLIDE_F: 0.92, SLIDE_R: 0.8,   // force kept once fully sliding (fraction of peak)
  FALL: 1.6,                     // how fast the force drops past the peak
  TURNIN_LOSS: 0.3, TURNIN_RISE: 0.3, TURNIN_FALL: 0.6, TURNIN_MIN_U: 13, // hard steering + throttle at speed progressively unsticks the rear (works with digital touch/keys, no handbrake needed)
  THROTTLE_OVERSTEER: 0.3,      // rear lateral grip lost at full throttle (wheelspin)
  HANDBRAKE_GRIP: 0.3, HANDBRAKE_DECEL: 4,
  ASSIST: 0.9, ASSIST_MAX: 0.5, // counter-steer assist: extra front angle = ASSIST * body slip angle (capped)
  MAX_ANGLE: 0.8, SPIN_STIFF: 14, // past MAX_ANGLE (rad) the nose is pulled back towards the velocity
  YAW_DAMP: 1.5,
  RECOVER: 2,                    // self-straightening off throttle (1/s²)
  BRAKE_MUL: 0.55,
  SLIDE_DRAG: 0.7,              // share of the tyres' along-path drag kept while sliding
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// tyre curve: linear-ish up to the peak, then falls to `slide` (normalized force, sign of alpha)
function tire(alpha, peak, slide) {
  const x = Math.abs(alpha) / peak;
  const f = x < 1 ? x * (2 - x) : Math.max(slide, 1 - (x - 1) * (1 - slide) * DRIFT.FALL);
  return alpha < 0 ? -f : f;
}

// per-car numbers squeezed into the drift band (cached on the stats object)
function profile(s) {
  if (s._drift) return s._drift;
  const g = clamp(9 + (s.grip - 10) * 0.12, 9, 11);
  const acc = 8.8 + ((clamp(s.accel, 6, 14.5) - 6) / 8.5) * 3.2;
  const stab = clamp(s.stability, 0.6, 1.25);
  const p = {
    capF: g * DRIFT.FRONT_MU * (DRIFT.B / (DRIFT.A + DRIFT.B)),
    capR: g * DRIFT.REAR_MU * (0.92 + 0.08 * stab) * (DRIFT.A / (DRIFT.A + DRIFT.B)),
    acc, vmax: Math.min(s.vmax, 70), brake: Math.min(s.brake, 16) * DRIFT.BRAKE_MUL + 4,
    k2: DRIFT.K2 / clamp(0.9 + 0.06 * s.handling, 0.9, 1.1),
  };
  Object.defineProperty(s, '_drift', { value: p, enumerable: false });
  return p;
}

export function stepDrift(c, s, input, track, dt) {
  const P = profile(s), D = DRIFT;
  const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
  let u = c.vx * sin + c.vz * cos;          // forward
  let v = c.vx * cos - c.vz * sin;          // left
  let r = c.yawRate;
  const grass = c.onGrass, gm = (grass ? PHYS.GRASS_GRIP : 1) * (track.gripMul ?? 1);
  const thr = input.throttle, brk = input.brake, hb = input.handbrake && Math.abs(u) > 2;
  const sp = Math.hypot(u, v);

  c.steer += (input.steer - c.steer) * Math.min(1, D.STEER_RATE * dt);
  const lock = D.LOCK / (1 + Math.max(0, u) * D.LOCK_FALLOFF);
  const ue = Math.max(Math.abs(u), 4);
  const beta = u > 1 ? Math.atan2(v, u) : 0; // + = velocity points left of the nose
  let delta = -c.steer * lock + clamp(beta * D.ASSIST, -D.ASSIST_MAX, D.ASSIST_MAX);
  delta = clamp(delta, -(D.LOCK + D.ASSIST_MAX), D.LOCK + D.ASSIST_MAX);

  // longitudinal drive / brakes (rear-driven feel)
  const vmax = P.vmax * (grass ? PHYS.GRASS_VMAX : 1);
  let fx = 0;
  if (thr > 0) {
    if (u < -0.5) fx += P.brake * thr;
    else { const q = u / vmax; fx += P.acc * thr * Math.max(0, 1 - q * q); }
  }
  if (brk > 0) {
    if (u > 0.5) fx -= P.brake * brk;
    else if (u > -PHYS.REVERSE_MAX) fx -= PHYS.REVERSE_ACCEL * brk;
  }
  if (thr === 0 && brk === 0) fx -= Math.sign(u) * Math.min(Math.abs(u) / dt, PHYS.ENGINE_BRAKE);
  fx -= Math.sign(u) * (PHYS.ROLL_DRAG + PHYS.AERO_DRAG * u * u);
  if (u > vmax) fx -= (u - vmax) * 1.5;
  if (grass) fx -= u * PHYS.GRASS_DRAG;
  if (hb) fx -= Math.sign(u) * D.HANDBRAKE_DECEL;

  // turn-in oversteer: hold steering + throttle at speed and the rear lets go gradually; ease off and it grips back
  const want = thr > 0.4 && u > D.TURNIN_MIN_U && Math.abs(c.steer) > 0.55 ? 1 : 0;
  c.dh = clamp((c.dh || 0) + (want ? dt / D.TURNIN_RISE : -dt / D.TURNIN_FALL), 0, 1);

  if (u > 1) {
    // lateral tyre forces from slip angles
    const af = delta - Math.atan2(v + D.A * r, ue);
    const ar = -Math.atan2(v - D.B * r, ue);
    const spin = clamp(u / 12, 0, 1);
    let capR = P.capR * gm * (1 - D.THROTTLE_OVERSTEER * thr * spin) * (1 - D.TURNIN_LOSS * c.dh);
    if (hb) capR *= D.HANDBRAKE_GRIP;
    const capF = P.capF * gm;
    const fyf = capF * tire(af, D.PEAK_F, D.SLIDE_F), fyr = capR * tire(ar, D.PEAK_R, D.SLIDE_R);
    const cd = Math.cos(delta), sd = Math.sin(delta);
    let dr = (D.A * fyf * cd - D.B * fyr) / P.k2 - r * D.YAW_DAMP;
    dr += D.RECOVER * (1 - thr) * (hb ? 0 : 1) * beta * Math.min(1, u / 10); // off throttle the slide straightens out by itself
    if (beta > D.MAX_ANGLE) dr += D.SPIN_STIFF * (beta - D.MAX_ANGLE);
    else if (beta < -D.MAX_ANGLE) dr += D.SPIN_STIFF * (beta + D.MAX_ANGLE);
    // tyre force in the car frame; the part that brakes the car along its path is softened (arcade: slides keep speed)
    let tu = -fyf * sd, tv = fyf * cd + fyr;
    const par = (tu * u + tv * v) / Math.max(sp, 0.1);
    if (par < 0) { const k = (par * (1 - D.SLIDE_DRAG)) / Math.max(sp, 0.1); tu -= k * u; tv -= k * v; }
    const du = fx + tu + v * r;
    const dv = tv - u * r;
    u += du * dt; v += dv * dt; r += dr * dt;
    // very slow: blend towards the plain kinematic model (no jitter while parking)
    const w = clamp((sp - 2) / 5, 0, 1);
    if (w < 1) { const rk = (u * Math.tan(delta)) / (D.A + D.B); r += (rk - r) * (1 - w); v *= w; }
  } else {
    // creeping / reversing: kinematic
    u += fx * dt;
    if (Math.sign(u) !== Math.sign(u - fx * dt) && thr === 0 && brk === 0) u = 0;
    r = (u * Math.tan(-c.steer * D.LOCK)) / (D.A + D.B);
    v *= Math.exp(-10 * dt);
  }
  c.yawRate = r;
  c.yaw += r * dt;
  const s2 = Math.sin(c.yaw), c2 = Math.cos(c.yaw);
  c.vx = u * s2 + v * c2;
  c.vz = u * c2 - v * s2;
  c.vf = u; c.vr = -v;
  c.beta = beta;
  c.x += c.vx * dt; c.z += c.vz * dt;
  c.slip = Math.abs(v) * 0.9; // drives smoke / tyre squeal
  c.braking = brk > 0 && u > 8;
  trackContact(c, s, track);
}
