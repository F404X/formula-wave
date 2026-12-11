// Arcade bicycle-model car physics. Pure functions over plain state objects.
// Heading convention: forward = (sin yaw, cos yaw) in (x, z); right = (-cos yaw, sin yaw).
import { PHYS, TRACK } from './config.js';

export function createCarState() {
  return {
    x: 0, z: 0, yaw: 0, vx: 0, vz: 0, yawRate: 0, steer: 0,
    vf: 0, vr: 0, speed: 0,
    idx: 0, prevIdx: 0, d: 0, jumped: false,
    onGrass: false, onKerb: false, hit: 0, slip: 0, braking: false,
    loc: { idx: 0, t: 0, d: 0, dist: 0, nx: 0, nz: 0, global: false },
  };
}

export function placeOnTrack(c, track, idx) {
  c.x = track.px[idx]; c.z = track.pz[idx];
  c.yaw = Math.atan2(track.tx[idx], track.tz[idx]);
  c.vx = c.vz = c.yawRate = c.steer = c.vf = c.vr = c.speed = 0;
  c.idx = c.prevIdx = idx; c.hit = 0; c.slip = 0; c.onGrass = false;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// input: { steer -1..1 (+ = right), throttle 0..1, brake 0..1, handbrake bool }
export function stepCar(c, s, input, track, dt) {
  const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
  let vf = c.vx * sin + c.vz * cos;
  let vr = -c.vx * cos + c.vz * sin;
  const sp = Math.abs(vf);
  const grass = c.onGrass;
  const hb = input.handbrake && sp > 2;

  // --- steering / yaw ---
  c.steer += (input.steer - c.steer) * Math.min(1, PHYS.STEER_RATE * dt);
  const steerMax = PHYS.MAX_STEER / (1 + sp * PHYS.STEER_SPEED_FALLOFF);
  const delta = -c.steer * steerMax; // + = left
  let target = (vf * Math.tan(delta)) / PHYS.WHEELBASE;
  const grip = s.grip * (grass ? PHYS.GRASS_GRIP : 1) * (track.gripMul ?? 1); // gripMul: dirt roads (endless maps)
  const maxYaw = (grip * (hb ? PHYS.HANDBRAKE_YAW : 1)) / Math.max(sp, 3);
  const limited = clamp(target, -maxYaw, maxYaw);
  const excess = Math.abs(target - limited);
  target = limited;
  const resp = (PHYS.YAW_RESPONSE * s.handling * 750) / s.mass;
  c.yawRate += (target - c.yawRate) * Math.min(1, resp * dt);
  c.yaw += c.yawRate * dt;

  // --- longitudinal ---
  const vmax = s.vmax * (grass ? PHYS.GRASS_VMAX : 1);
  let acc = 0;
  const thr = input.throttle, brk = input.brake;
  if (thr > 0) {
    if (vf < -0.5) acc += s.brake * thr;
    else { const r = vf / vmax; acc += s.accel * thr * Math.max(0, 1 - r * r); }
  }
  if (brk > 0) {
    if (vf > 0.5) acc -= s.brake * brk;
    else if (vf > -PHYS.REVERSE_MAX) acc -= PHYS.REVERSE_ACCEL * brk;
  }
  if (thr === 0 && brk === 0) acc -= Math.sign(vf) * Math.min(sp / dt, PHYS.ENGINE_BRAKE);
  acc -= Math.sign(vf) * (PHYS.ROLL_DRAG + PHYS.AERO_DRAG * vf * vf);
  if (vf > vmax) acc -= (vf - vmax) * 1.5;
  if (grass) acc -= vf * PHYS.GRASS_DRAG;
  if (hb) acc -= Math.sign(vf) * PHYS.HANDBRAKE_DECEL;
  acc -= Math.sign(vf) * excess * sp * PHYS.UNDERSTEER_SCRUB;
  const nvf = vf + acc * dt;
  vf = Math.sign(nvf) !== Math.sign(vf) && thr === 0 && brk === 0 ? 0 : nvf;

  // --- lateral: heading changed, velocity re-expressed in new car frame ---
  const sin2 = Math.sin(c.yaw), cos2 = Math.cos(c.yaw);
  // rotate (vf,vr) from old frame into new frame
  const da = c.yawRate * dt;
  const ca = Math.cos(da), sa = Math.sin(da);
  let f2 = vf * ca - vr * sa;
  let r2 = vf * sa + vr * ca;
  const latGrip = PHYS.LAT_GRIP_DECAY * s.stability * (grass ? PHYS.GRASS_GRIP : 1) * (hb ? PHYS.HANDBRAKE_GRIP : 1) * (track.gripMul ?? 1);
  const keep = Math.exp(-latGrip * dt);
  const lost = r2 * (1 - keep);
  r2 -= lost;
  if (f2 >= 0) f2 += Math.abs(lost) * PHYS.LAT_REDIRECT; else f2 -= Math.abs(lost) * PHYS.LAT_REDIRECT;

  c.vx = f2 * sin2 - r2 * cos2;
  c.vz = f2 * cos2 + r2 * sin2;
  c.vf = f2; c.vr = r2;
  c.x += c.vx * dt; c.z += c.vz * dt;
  c.slip = Math.abs(r2) + excess * sp * 0.5;
  c.braking = brk > 0 && vf > 8;

  trackContact(c, s, track);
}

// Barrier / kerb / grass contact against the track's centerline (shared by the race and drift models).
export function trackContact(c, s, track) {
  const loc = track.locate(c.x, c.z, c.idx, c.loc);
  c.prevIdx = c.idx; c.idx = loc.idx; c.d = loc.d; c.jumped = loc.global;
  const HW = track.halfWidth ?? TRACK.HALF_WIDTH; // per-track road width / barrier offset (endless maps), default = TRACK
  c.onKerb = loc.dist > HW && loc.dist <= HW + TRACK.KERB_WIDTH;
  c.onGrass = loc.dist - PHYS.CAR_HALF_WIDTH * 0.5 > HW + TRACK.KERB_WIDTH;
  c.hit = 0;
  const lim = (track.barrier ?? TRACK.BARRIER_DIST) - PHYS.CAR_HALF_WIDTH;
  if (loc.dist > lim) {
    const sg = Math.sign(loc.d), nx = loc.nx * sg, nz = loc.nz * sg; // outward
    c.x -= nx * (loc.dist - lim); c.z -= nz * (loc.dist - lim);
    const vn = c.vx * nx + c.vz * nz;
    if (vn > 0) {
      // bounce the normal part; tangential loss proportional to impact (grazing costs little)
      const tvx = c.vx - vn * nx, tvz = c.vz - vn * nz;
      const vt = Math.hypot(tvx, tvz);
      const keepT = vt > 0 ? Math.max(0, vt - vn * PHYS.BARRIER_FRICTION * (s.mass / 750)) / vt : 0;
      const bounce = vn * PHYS.BARRIER_RESTITUTION;
      c.vx = tvx * keepT - nx * bounce;
      c.vz = tvz * keepT - nz * bounce;
      // turn the nose a little towards the wall direction so the car can drive away
      const ty = Math.atan2(tvx, tvz);
      let dy = Math.atan2(Math.sin(ty - c.yaw), Math.cos(ty - c.yaw));
      if (Math.abs(dy) < Math.PI / 2) c.yaw += dy * Math.min(0.5, vn / 30);
      c.yawRate *= 0.4;
      c.hit = vn;
    }
  }
  c.speed = Math.hypot(c.vx, c.vz);
}
