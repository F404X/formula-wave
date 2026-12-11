// DEV ONLY (?debug): drives along the centerline to prove the track is completable and
// measure lap times. Loaded through a dynamic import, never in normal play.
import { PHYS } from './config.js';

export function createAutopilot(track, stats, margin = 0.92) {
  const { n, k, step } = track;
  const v = new Float32Array(n);
  const lat = stats.grip * margin;
  for (let i = 0; i < n; i++) {
    let km = 1e-5;
    for (let j = -6; j <= 6; j++) km = Math.max(km, Math.abs(k[(i + j + n) % n]));
    v[i] = Math.min(stats.vmax, Math.sqrt(lat / km));
  }
  const dec = stats.brake * 0.8; // the proportional brake below lags the profile; 0.9 overshot 300+ km/h braking zones
  for (let pass = 0; pass < 2; pass++)
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n;
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * dec * step));
    }

  return function drive(car, input) {
    const sp = Math.max(Math.abs(car.vf), 1);
    // Stanley controller + curvature feed-forward, previewing ahead to cover yaw lag
    const ti = (car.idx + 1 + Math.round((sp * 0.12) / step)) % n;
    let he = Math.atan2(track.tx[ti], track.tz[ti]) - car.yaw;
    he = Math.atan2(Math.sin(he), Math.cos(he));
    const delta = he + Math.atan((2.2 * car.d) / (sp + 3)) + Math.atan(PHYS.WHEELBASE * k[ti]);
    const steerMax = PHYS.MAX_STEER / (1 + sp * PHYS.STEER_SPEED_FALLOFF);
    input.steer = Math.max(-1, Math.min(1, -delta / steerMax));
    const target = v[(car.idx + 3) % n];
    const err = target - car.vf;
    input.throttle = err > 0 ? Math.min(1, err / 2 + 0.2) : 0;
    input.brake = err < -0.5 ? Math.min(1, -err / 4) : 0;
    input.handbrake = false;
  };
}

// Endless maps: the same steering controller, but there is no lap to precompute a speed profile for, so the target speed
// is the slowest corner within ~220 m ahead (allowing for braking distance), capped at `cap` m/s.
export function createEndlessPilot(track, stats, cap = Infinity) {
  const { n, k, step } = track, M = n - 1;
  const lat = stats.grip * (track.gripMul ?? 1) * 0.85, dec = stats.brake * 0.7, top = Math.min(stats.vmax, cap);
  return function drive(car, input) {
    const sp = Math.max(Math.abs(car.vf), 1);
    const ti = (car.idx + 1 + Math.round((sp * 0.12) / step)) & M;
    let he = Math.atan2(track.tx[ti], track.tz[ti]) - car.yaw;
    he = Math.atan2(Math.sin(he), Math.cos(he));
    const delta = he + Math.atan((2.2 * car.d) / (sp + 3)) + Math.atan(PHYS.WHEELBASE * k[ti]);
    const steerMax = PHYS.MAX_STEER / (1 + sp * PHYS.STEER_SPEED_FALLOFF);
    input.steer = Math.max(-1, Math.min(1, -delta / steerMax));
    let target = top;
    for (let j = 0; j <= 110; j += 2) target = Math.min(target, Math.sqrt(lat / Math.max(1e-5, Math.abs(k[(car.idx + j) & M])) + 2 * dec * j * step));
    const err = target - car.vf;
    input.throttle = err > 0 ? Math.min(1, err / 2 + 0.2) : 0;
    input.brake = err < -0.5 ? Math.min(1, -err / 4) : 0;
    input.handbrake = false;
  };
}
