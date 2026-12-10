// Offline check of the engine sound: synth + drivetrain driven through game-like scenarios.
// usage: node scripts/enginecheck.mjs [outDir]   (outDir e.g. shots/audio -> writes one WAV per engine x scenario)
// Asserts: no NaN/Inf, peak, clicks, crest factor, loudness spread across engines, rev-up/down times, pitch.
import { writeFileSync, mkdirSync } from 'node:fs';
import { EngineSynth, ENGINES } from '../src/engineSynth.js';
import { createDrivetrain } from '../src/drivetrain.js';
import { CARS } from '../src/cars.js';

const SR = 48000, FPS = 60, BLK = SR / FPS, out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
function wav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return b;
}
// biquad over a whole buffer (returns new array)
function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
const meanSq = (x) => { let s = 0; for (const v of x) s += v * v; return s / x.length; };
// ITU-R BS.1770 K-weighting (48 kHz coefficients), ungated -> approximate LUFS
const lufs = (x) => -0.691 + 10 * Math.log10(meanSq(biquad(biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621)) + 1e-12);
// share of energy above ~4 kHz (2nd-order RBJ high-pass) = "piercing" indicator
function hfShare(x) {
  const w = (2 * Math.PI * 4000) / SR, al = Math.sin(w) / (2 * 0.707), c = Math.cos(w), a0 = 1 + al;
  return meanSq(biquad(x, (1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0)) / (meanSq(x) + 1e-12);
}
// A-weighted level (dB) and spectral centroid via a Hann-windowed FFT (Welch average)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k), u = i + k, w = u + len / 2;
      const tr = re[w] * c - im[w] * s, ti = re[w] * s + im[w] * c;
      re[w] = re[u] - tr; im[w] = im[u] - ti; re[u] += tr; im[u] += ti;
    }
  }
}
function spectrum(x) {
  const N = 4096, pw = new Float64Array(N / 2); let frames = 0;
  for (let o = 0; o + N <= x.length; o += N / 2, frames++) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im); for (let k = 0; k < N / 2; k++) pw[k] += re[k] * re[k] + im[k] * im[k];
  }
  let a = 0, tot = 0, cen = 0;
  for (let k = 1; k < N / 2; k++) {
    const f = (k * SR) / N, f2 = f * f;
    const ra = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
    a += pw[k] * ra * ra * 1.2589; tot += pw[k]; cen += pw[k] * f;
  }
  return { dBA: 10 * Math.log10(a / frames / (N * N * 0.375 / 2) + 1e-12), centroid: cen / tot };
}
function pitch(x, fExp) { // dominant period via autocorrelation around the expected one
  let best = 0, bl = 1;
  for (let lag = Math.floor(SR / (fExp * 1.6)); lag <= Math.ceil(SR / (fExp / 1.6)); lag++) {
    let s = 0; for (let i = 0; i < x.length - lag; i++) s += x[i] * x[i + lag];
    if (s > best) { best = s; bl = lag; }
  }
  return SR / bl;
}
function stats(x) {
  let peak = 0, bad = 0, jump = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]; if (!Number.isFinite(v)) { bad++; continue; }
    peak = Math.max(peak, Math.abs(v)); if (i) jump = Math.max(jump, Math.abs(v - x[i - 1]));
  }
  const rms = Math.sqrt(meanSq(x));
  return { bad, peak, jump, crest: 20 * Math.log10(peak / (rms + 1e-12)), rms };
}

// arcade longitudinal model like physics.js: thrust fades to 0 at vmax, brake decel, drag
const carFor = (eng) => CARS.find((c) => c.engine === eng);
// scenario: (t, st) -> { thr, engaged, brake, wall, grass }; st carries v and anything else
const SCEN = {
  idle: { dur: 2, f: () => ({ thr: 0, engaged: false }) },
  rev: { dur: 6, f: (t) => ({ thr: (t > 0.5 && t < 0.7) || (t > 1.6 && t < 1.75) || (t > 2.6 && t < 4) ? 1 : 0, engaged: false }) },
  launch: { dur: 7, f: (t) => ({ thr: t > 0.4 ? 1 : 0, engaged: t > 2.5 }) }, // hold launch revs in the countdown, GO at 2.5 s
  brake: { dur: 5, v0: 0.9, f: (t) => ({ thr: t < 0.8 ? 1 : 0, brake: t > 1 && t < 4.2, engaged: true }) }, // downshifts
  wall: { dur: 6, f: (t) => ({ thr: t > 0.5 && t < 5 ? 1 : 0, engaged: true, wall: true }) },
  liftoff: { dur: 4, v0: 0.45, f: (t) => ({ thr: t < 1.5 ? 1 : 0, engaged: true }) },
  grass: { dur: 4, v0: 0.3, f: () => ({ thr: 1, engaged: true, grass: true }) },
  reverse: { dur: 3, f: (t) => ({ thr: t > 0.3 ? 1 : 0, engaged: true, reverse: true }) },
};
function run(id, name, sc, synth) {
  const def = carFor(id), s = def.stats, d = createDrivetrain(); d.setCar(def);
  const syn = synth || new EngineSynth(SR); if (!synth) syn.setProfile(ENGINES[id]);
  let v = (sc.v0 || 0) * s.vmax;
  const n = Math.round(sc.dur * FPS), buf = new Float32Array(n * BLK), trace = [];
  for (let k = 0; k < n; k++) {
    const t = k / FPS, dt = 1 / FPS, c = sc.f(t);
    if (c.engaged && !c.wall) {
      if (c.reverse) v = Math.max(-8, v - 6 * c.thr * dt);
      else {
        const r = v / s.vmax;
        v += (s.accel * c.thr * Math.max(0, 1 - r * r) - (c.brake ? s.brake : 0) - 0.2 - 0.0003 * v * v - (c.grass ? v * 0.4 : 0)) * dt;
        v = Math.max(0, v);
      }
    }
    d.update(v, c.thr, dt, c.engaged, !!c.grass);
    if (!Number.isFinite(d.rpm)) throw new Error(`${id} ${name}: rpm NaN`);
    trace.push([t, d.rpm, d.gear, d.load]);
    syn.set(d.rpm, d.load, d.cut, 1);
    syn.render(buf.subarray(k * BLK, (k + 1) * BLK));
  }
  return { buf, trace, d };
}
// time from t0 until rpm first crosses `level` (direction up/down)
const cross = (tr, t0, level, up) => { const e = tr.find(([t, r]) => t >= t0 && (up ? r >= level : r <= level)); return e ? e[0] - t0 : Infinity; };

let fail = 0;
const failIf = (cond, msg) => { if (cond) { fail++; console.log('  FAIL', msg); } };
const loud = {}, t0 = performance.now(); let rendered = 0;
for (const [id, p] of Object.entries(ENGINES)) {
  const res = {};
  for (const [name, sc] of Object.entries(SCEN)) {
    const r = run(id, name, sc); res[name] = r; rendered += sc.dur;
    if (out) writeFileSync(`${out}/${id}-${name}.wav`, wav(r.buf));
    const st = stats(r.buf);
    failIf(st.bad, `${id} ${name}: ${st.bad} NaN samples`);
    failIf(st.peak > 0.9, `${id} ${name}: peak ${st.peak.toFixed(2)}`);
    failIf(st.jump > 0.5, `${id} ${name}: click, max jump ${st.jump.toFixed(2)}`);
    r.st = st;
    if (process.env.TRACE === id) console.log(`  ${name.padEnd(8)} peak ${st.peak.toFixed(2)} crest ${st.crest.toFixed(1)} ${lufs(r.buf).toFixed(1)} LUFS`);
  }
  // full-throttle loudness: the launch run through the gears after GO
  const L = res.launch.buf.subarray(SR * 3, SR * 7), I = res.idle.buf.subarray(SR, SR * 2);
  const H = res.launch.buf.subarray(SR * 1.5, SR * 2.4), lvl = (x) => (spectrum(x).dBA + lufs(x)) / 2;
  const sp = spectrum(L); loud[id] = (sp.dBA + lufs(L)) / 2; // between A-weighting (quiet listening) and K-weighting
  const tr = res.rev.trace, launchRpm = p.launch;
  const rise = cross(tr, 2.6, p.idle + (launchRpm - p.idle) * 0.9, true); // blip from idle to 90% of launch hold
  const fall = cross(tr, 4, p.idle * 1.15, false);
  const wallEnd = res.wall.trace.filter(([t]) => t > 4 && t < 5).map(([, r]) => r);
  const wallAvg = wallEnd.reduce((a, b) => a + b, 0) / wallEnd.length;
  const lt = res.launch.trace, goMin = Math.min(...lt.filter(([t]) => t > 2.5 && t < 3.5).map(([, r]) => r));
  const hold = lt.find(([t]) => t >= 2.4)[1];
  const maxCrest = Math.max(...Object.values(res).map((r) => r.st.crest));
  const maxJump = Math.max(...Object.values(res).map((r) => r.st.jump)), maxPeak = Math.max(...Object.values(res).map((r) => r.st.peak));
  if (process.env.TRACE === id) for (const n of ['launch', 'brake', 'wall']) console.log(n, res[n].trace.filter((_, i) => i % 3 === 0).map(([t, r, g, l]) => `${t.toFixed(2)}:${Math.round(r)}/${g}/${l.toFixed(2)}`).join(' '));
  console.log(`${id.padEnd(8)} load ${sp.dBA.toFixed(1)} dBA ${lufs(L).toFixed(1)} LUFS  idle ${spectrum(I).dBA.toFixed(1)} dBA ${lufs(I).toFixed(1)} LUFS  centroid ${sp.centroid.toFixed(0)}Hz  hf>4k ${(hfShare(L) * 100).toFixed(1)}%  peak ${maxPeak.toFixed(2)}  jump ${maxJump.toFixed(2)}  crest ${maxCrest.toFixed(1)}dB`);
  console.log(`         level vs full load: idle ${(lvl(I) - loud[id]).toFixed(1)} dB, countdown hold ${(lvl(H) - loud[id]).toFixed(1)} dB`);
  console.log(`         rise idle->launch ${(rise * 1000).toFixed(0)}ms (${Math.round((launchRpm - p.idle) * 0.9 / rise)} rpm/s)  fall ->idle ${(fall * 1000).toFixed(0)}ms  hold ${Math.round(hold)}  GO dip ${Math.round(goMin)}  wall ${Math.round(wallAvg)}  gears ${res.launch.d.gear}`);
  failIf(maxCrest > 22, `${id}: crest ${maxCrest.toFixed(1)} dB`);
  const f1 = p.redline > 12000;
  failIf(!(rise > (f1 ? 0.15 : 0.25) && rise < (f1 ? 0.8 : 1.5)), `${id}: rise ${rise.toFixed(2)} s out of range`);
  failIf(!(fall > 0.2 && fall < (f1 ? 1.5 : 3.5)), `${id}: fall ${fall.toFixed(2)} s out of range`);
  failIf(Math.abs(hold - launchRpm) > launchRpm * 0.08, `${id}: countdown hold ${Math.round(hold)} vs launch ${launchRpm}`);
  failIf(!(goMin < hold * 0.97), `${id}: no rpm dip at GO`);
  failIf(wallAvg > p.redline * 0.7, `${id}: wall push sits at ${Math.round(wallAvg)} rpm`);
  failIf(res.launch.d.gear < 2, `${id}: no upshift in launch run`);
  // pitch must follow the firing frequency at steady rpm (even-fire engines)
  const syn = new EngineSynth(SR); syn.setProfile(p);
  for (const frac of [0.2, 0.6, 0.9]) {
    const rpm = p.idle + (p.redline - p.idle) * frac, b = new Float32Array(SR / 2);
    syn.set(rpm, 1, false, 1); syn.render(b); syn.render(b);
    const fFire = (rpm / 60) * (p.cyl / 2), ratio = pitch(b.subarray(0, 12000), fFire) / fFire;
    failIf(p.header[0] === p.header[1] && ![0.5, 1, 2].some((r) => Math.abs(ratio - r) < 0.08 * r), `${id}: pitch ratio ${ratio.toFixed(2)} at ${Math.round(rpm)} rpm`);
  }
}
const lv = Object.values(loud), spread = Math.max(...lv) - Math.min(...lv);
console.log(`loudness spread across engines ${spread.toFixed(1)} dB (mean of dBA and LUFS)`);
failIf(spread > 3, `loudness spread ${spread.toFixed(1)} dB`);
// car switch mid-sound must not click
{
  const syn = new EngineSynth(SR); syn.setProfile(ENGINES.v10f1);
  const b = new Float32Array(SR); syn.set(15000, 1, false, 1); syn.render(b.subarray(0, SR / 2));
  syn.setProfile(ENGINES.v8cross); syn.set(900, 0.2, false, 1); syn.render(b.subarray(SR / 2));
  const st = stats(b); console.log(`car switch: peak ${st.peak.toFixed(2)} jump ${st.jump.toFixed(2)}`);
  failIf(st.bad || st.jump > 0.5, 'click/NaN on car switch');
  if (out) writeFileSync(`${out}/switch.wav`, wav(b));
}
// CPU: heaviest engine at high rpm, render cost vs real time
{
  let worst = 0, wid = '';
  for (const [id, p] of Object.entries(ENGINES)) {
    const syn = new EngineSynth(SR); syn.setProfile(p); const b = new Float32Array(128);
    syn.set(p.redline * 0.95, 1, false, 1);
    const t = performance.now(); for (let i = 0; i < (SR * 3) / 128; i++) syn.render(b);
    const pct = ((performance.now() - t) / 3000) * 100; if (pct > worst) { worst = pct; wid = id; }
  }
  console.log(`CPU: heaviest ${wid} ${worst.toFixed(2)}% of real time (Node, one core); total ${rendered.toFixed(0)} s audio in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  failIf(worst > 5, 'synth too slow');
}
console.log(fail ? `${fail} FAILURES` : 'all engine checks passed');
process.exitCode = fail ? 1 : 0;
