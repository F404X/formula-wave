// Lap timing: invisible checkpoints, 3 sectors, per-sample splits for the delta.
import { TRACK } from './config.js';

export const SPLIT_EVERY = 4; // store one split time every N samples

export function createTimer(track) {
  const { n, checkpoints, sectors } = track;
  const T = {
    time: 0, lap: 1, running: false, nextCp: 0, valid: true,
    sectorTimes: [0, 0, 0], sectorStart: 0, sector: 0,
    splits: new Float32Array(Math.ceil(n / SPLIT_EVERY)).fill(-1),
    events: [], // filled during update, consumed by caller
  };

  T.reset = () => {
    T.time = 0; T.lap = 1; T.running = false; T.nextCp = 0; T.valid = true;
    T.sectorTimes = [0, 0, 0]; T.sectorStart = 0; T.sector = 0; T.splits.fill(-1); T.events.length = 0;
  };
  T.invalidate = () => { if (T.valid) { T.valid = false; T.events.push({ type: 'invalid' }); } };

  // Called after each physics step with the car's track index before/after the step.
  T.update = (dt, prev, idx, jumped) => {
    if (!T.running) return;
    const t0 = T.time;
    T.time += dt;
    const fwd = (idx - prev + n) % n;
    if (fwd === 0 || fwd > n / 2) return; // standing still or going backwards
    if (jumped || fwd > TRACK.MAX_PROGRESS_STEP) { T.invalidate(); return; } // teleport / cut
    for (let s = 1; s <= fwd; s++) {
      const i = (prev + s) % n;
      const ti = t0 + (dt * s) / fwd;
      if (i % SPLIT_EVERY === 0) T.splits[i / SPLIT_EVERY] = ti;
      if (T.nextCp < checkpoints.length && i === checkpoints[T.nextCp]) T.nextCp++;
      if (T.sector < 2 && i === sectors[T.sector]) {
        T.sectorTimes[T.sector] = ti - T.sectorStart;
        T.events.push({ type: 'sector', sector: T.sector, time: T.sectorTimes[T.sector] });
        T.sectorStart = ti; T.sector++;
      }
      if (i === 0) finishLap(ti);
    }
  };

  function finishLap(ti) {
    const missed = T.nextCp < checkpoints.length;
    if (missed) T.valid = false;
    T.sectorTimes[2] = ti - T.sectorStart;
    T.events.push({ type: 'sector', sector: 2, time: T.sectorTimes[2] });
    T.events.push({ type: 'lap', time: ti, valid: T.valid, sectors: T.sectorTimes.slice(), splits: T.splits.slice() });
    T.time -= ti; T.lap++; T.nextCp = 0; T.valid = true;
    T.sectorStart = 0; T.sector = 0; T.sectorTimes = [0, 0, 0]; T.splits.fill(-1); T.splits[0] = 0;
  }

  return T;
}

export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}
