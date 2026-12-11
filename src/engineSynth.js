// Procedural engine sound: every cylinder firing is an exhaust pressure pulse pushed into
// pipes modeled as waveguides (delay line + reflection). No samples.
// Runs inside an AudioWorklet (engineWorklet.js) or a ScriptProcessor fallback.

const C_EXHAUST = 480; // speed of sound in hot exhaust gas, m/s
const AGC_T2 = 0.12 * 0.12; // output compressor target (rms²)

// Engine profiles. fire = firing angles over the 720° four-stroke cycle; bank = which header each
// cylinder exhausts into. Pipe lengths in meters, refl = reflection at the open end (negative),
// pulse = blowdown width as a fraction of the firing interval, muffler = low-pass Hz.
// Dynamics (drivetrain.js): launch = rpm held before GO, peak = torque peak / redline,
// rev = free-rev rpm/s at full manifold, fall = friction decel rpm/s at redline, man = intake lag s.
// Output: drive = soft-clip amount (kept low: no harsh distortion), gain = loudness trim
// (scripts/enginecheck.mjs keeps all engines within a few dB A-weighted at full load).
const even = (n) => Array.from({ length: n }, (_, i) => (720 / n) * i);
const alt = (n) => Array.from({ length: n }, (_, i) => i % 2);
export const ENGINES = {
  // inline-4, 2.0 NA roadster
  i4: { cyl: 4, fire: even(4), bank: [0, 0, 0, 0], idle: 850, redline: 7500, limiter: 7700, launch: 4000,
    peak: 0.65, rev: 12000, fall: 7000, man: 0.1,
    header: [0.72, 0.72], tail: 1.9, refl: -0.6, pulse: 0.5, muffler: 2400, noise: 0.22, lope: 0.04, drive: 0.8, gain: 2.05 },
  // twin-rotor Wankel: 2 rotors x 1 firing per shaft rev, sharp peripheral-port pulses ("brap")
  rotary: { cyl: 4, fire: even(4), bank: [0, 0, 0, 0], idle: 900, redline: 9000, limiter: 9200, launch: 5000,
    peak: 0.75, rev: 18000, fall: 9000, man: 0.08,
    header: [0.45, 0.45], tail: 1.4, refl: -0.58, pulse: 0.28, muffler: 3600, noise: 0.42, lope: 0.06, drive: 1.2, gain: 1.84 },
  // inline-6, 3.2 NA, firing 1-5-3-6-2-4 = even 120°
  i6: { cyl: 6, fire: even(6), bank: [0, 0, 0, 1, 1, 1], idle: 800, redline: 8000, limiter: 8200, launch: 4200,
    peak: 0.6, rev: 12000, fall: 7000, man: 0.1,
    header: [0.8, 0.8], tail: 2.2, refl: -0.62, pulse: 0.55, muffler: 2800, noise: 0.18, lope: 0.03, drive: 0.8, gain: 2.19 },
  // flat-plane V8: each bank is an even 180° four, banks interleaved -> even 90° scream
  v8flat: { cyl: 8, fire: even(8), bank: alt(8), idle: 1000, redline: 9000, limiter: 9200, launch: 4500,
    peak: 0.7, rev: 18000, fall: 10000, man: 0.07,
    header: [0.62, 0.62], tail: 1.6, refl: -0.66, pulse: 0.5, muffler: 3400, noise: 0.24, lope: 0.03, drive: 0.8, gain: 0.93 },
  // cross-plane V8, order 1-8-4-3-6-5-7-2 -> banks L R R L R L L R: uneven per bank = burble
  v8cross: { cyl: 8, fire: even(8), bank: [0, 1, 1, 0, 1, 0, 0, 1], idle: 650, redline: 7000, limiter: 7200, launch: 3500,
    peak: 0.5, rev: 9000, fall: 5500, man: 0.12,
    header: [0.7, 1.05], tail: 2.4, refl: -0.58, pulse: 0.6, muffler: 1900, noise: 0.2, lope: 0.12, drive: 1.0, gain: 1.66 },
  // 60° V12, 6.5 NA
  v12: { cyl: 12, fire: even(12), bank: alt(12), idle: 900, redline: 8900, limiter: 9100, launch: 4500,
    peak: 0.7, rev: 16000, fall: 9000, man: 0.08,
    header: [0.66, 0.66], tail: 1.8, refl: -0.52, pulse: 0.55, muffler: 3800, noise: 0.18, lope: 0.02, drive: 0.8, gain: 1.31 },
  // F1 3.0 V10 (2000s): 72° even, open short pipes, very high revs
  v10f1: { cyl: 10, fire: even(10), bank: alt(10), idle: 4200, redline: 18500, limiter: 18800, launch: 12500,
    peak: 0.78, rev: 58000, fall: 38000, man: 0.06,
    header: [0.42, 0.42], tail: 0.6, refl: -0.5, pulse: 0.5, muffler: 4500, noise: 0.2, lope: 0.02, drive: 0.8, gain: 0.7 },
  // F1 2.4 V8 (2006-13)
  v8f1: { cyl: 8, fire: even(8), bank: alt(8), idle: 4000, redline: 18000, limiter: 18300, launch: 11000,
    peak: 0.8, rev: 62000, fall: 41000, man: 0.05,
    header: [0.4, 0.4], tail: 0.6, refl: -0.5, pulse: 0.5, muffler: 4500, noise: 0.22, lope: 0.02, drive: 0.8, gain: 1.02 },
  // F1 3.5 V12 (early 90s)
  v12f1: { cyl: 12, fire: even(12), bank: alt(12), idle: 3800, redline: 15500, limiter: 15800, launch: 11000,
    peak: 0.75, rev: 46000, fall: 31000, man: 0.06,
    header: [0.42, 0.42], tail: 0.7, refl: -0.5, pulse: 0.5, muffler: 3200, noise: 0.18, lope: 0.02, drive: 0.8, gain: 0.96 },
  // F1 1.6 V6 turbo hybrid: turbine damps the exhaust, whistle on top
  v6t: { cyl: 6, fire: even(6), bank: alt(6), idle: 4000, redline: 15000, limiter: 15200, launch: 10000,
    peak: 0.7, rev: 40000, fall: 28000, man: 0.09, turbo: 1,
    header: [0.5, 0.5], tail: 0.8, refl: -0.55, pulse: 0.55, muffler: 3200, noise: 0.25, lope: 0.02, drive: 0.8, gain: 1.07 },

  // ---- road sports cars, second batch. Extras (all optional):
  // turbo = whistle level, whis = [Hz idle, Hz span] of the whistle; flut = lift-off blow-off level,
  // chat = compressor-surge flutter rate in Hz (0 = single blow-off valve whoosh);
  // sc = supercharger whine level, scr = whine Hz per crank rev/s (rotor lobes x belt ratio); pop = overrun/limiter crackle x.
  // inline-5 turbo (2.5 TFSI-like), order 1-2-4-5-3 = even 144°; unequal primaries -> the 5-cyl warble
  i5t: { cyl: 5, fire: even(5), bank: [0, 0, 1, 1, 0], idle: 850, redline: 7000, limiter: 7200, launch: 4200,
    peak: 0.55, rev: 11000, fall: 6500, man: 0.12, turbo: 1, whis: [1400, 3000], flut: 0.8, chat: 0, pop: 1.6,
    header: [0.6, 0.92], tail: 2.0, refl: -0.6, pulse: 0.55, muffler: 2700, noise: 0.2, lope: 0.05, drive: 0.9, gain: 2.14 },
  // bike-derived 3-cyl, 1-2-3 at even 240°: slow thump at low rpm, rasp at the top
  i3: { cyl: 3, fire: even(3), bank: [0, 0, 0], idle: 1300, redline: 10000, limiter: 10200, launch: 6000,
    peak: 0.72, rev: 26000, fall: 13000, man: 0.05, pop: 1.8,
    header: [0.5, 0.5], tail: 1.1, refl: -0.55, pulse: 0.5, muffler: 4200, noise: 0.3, lope: 0.06, drive: 1.0, gain: 2.67 },
  // cross-plane small-block V8 roadster with side exits: short pipes, raw crackle
  v8cl: { cyl: 8, fire: even(8), bank: [0, 1, 1, 0, 1, 0, 0, 1], idle: 850, redline: 6500, limiter: 6700, launch: 3600,
    peak: 0.55, rev: 12000, fall: 6500, man: 0.08, pop: 1.8,
    header: [0.45, 0.8], tail: 0.7, refl: -0.6, pulse: 0.55, muffler: 3600, noise: 0.3, lope: 0.12, drive: 1.1, gain: 1.76 },
  // inline-6 twin turbo, 1-5-3-6-2-4: laggy (man), slow to drop revs, whistle + chattering flutter on lift
  i6t: { cyl: 6, fire: even(6), bank: [0, 0, 0, 1, 1, 1], idle: 850, redline: 7600, limiter: 7800, launch: 4800,
    peak: 0.62, rev: 12500, fall: 6200, man: 0.16, turbo: 1.4, whis: [1500, 3000], flut: 1, chat: 11, pop: 2,
    header: [0.75, 0.75], tail: 2.6, refl: -0.6, pulse: 0.6, muffler: 2400, noise: 0.22, lope: 0.05, drive: 0.9, gain: 2.54 },
  // big-block 7.0 cross-plane V8, long-duration cam: heavy lope at idle, low and wide
  v8bb: { cyl: 8, fire: even(8), bank: [0, 1, 1, 0, 1, 0, 0, 1], idle: 700, redline: 6200, limiter: 6400, launch: 3000,
    peak: 0.45, rev: 7500, fall: 4500, man: 0.16, pop: 1.2,
    header: [0.9, 1.3], tail: 2.8, refl: -0.55, pulse: 0.65, muffler: 1500, noise: 0.25, lope: 0.38, drive: 1.2, gain: 2.02 },
  // flat-six (boxer), 1-6-2-4-3-5: banks alternate, even 120°, short pipes, mechanical air-cooled clatter
  f6: { cyl: 6, fire: even(6), bank: alt(6), idle: 850, redline: 8400, limiter: 8600, launch: 4600,
    peak: 0.72, rev: 15000, fall: 8500, man: 0.07, pop: 1.3,
    header: [0.5, 0.5], tail: 1.4, refl: -0.58, pulse: 0.5, muffler: 3600, noise: 0.32, lope: 0.04, drive: 0.9, gain: 1.39 },
  // supercharged 6.2 cross-plane V8: instant response, whine on top, loud burble
  v8sc: { cyl: 8, fire: even(8), bank: [0, 1, 1, 0, 1, 0, 0, 1], idle: 700, redline: 6200, limiter: 6400, launch: 3800,
    peak: 0.5, rev: 9500, fall: 5200, man: 0.11, sc: 0.1, scr: 20, pop: 1.4,
    header: [0.7, 1.1], tail: 2.4, refl: -0.56, pulse: 0.6, muffler: 2100, noise: 0.2, lope: 0.1, drive: 1.0, gain: 1.28 },
  // 120° V6 twin-turbo hybrid, mid-engine: even, high-pitched, quick spool + chatter
  v6tt: { cyl: 6, fire: even(6), bank: alt(6), idle: 900, redline: 8500, limiter: 8700, launch: 5000,
    peak: 0.62, rev: 17000, fall: 9500, man: 0.09, turbo: 1, whis: [1700, 3300], flut: 0.8, chat: 9, pop: 1.2,
    header: [0.5, 0.56], tail: 1.2, refl: -0.55, pulse: 0.55, muffler: 3500, noise: 0.22, lope: 0.03, drive: 0.9, gain: 1.46 },
  // 90° V10 (5.2), 1-6-5-10-2-7-3-8-4-9: even 72° howl
  v10: { cyl: 10, fire: even(10), bank: alt(10), idle: 950, redline: 8700, limiter: 8900, launch: 4800,
    peak: 0.72, rev: 17000, fall: 9500, man: 0.07, pop: 1.3,
    header: [0.55, 0.55], tail: 1.3, refl: -0.55, pulse: 0.52, muffler: 3800, noise: 0.2, lope: 0.02, drive: 0.85, gain: 0.93 },
  // 6.5 V12 hypercar, even 60°, short pipes and light flywheel: shrill, very quick revs
  v12h: { cyl: 12, fire: even(12), bank: alt(12), idle: 1000, redline: 9200, limiter: 9400, launch: 5200,
    peak: 0.78, rev: 20000, fall: 11000, man: 0.06, pop: 1,
    header: [0.48, 0.48], tail: 1.0, refl: -0.5, pulse: 0.5, muffler: 4300, noise: 0.2, lope: 0.02, drive: 0.85, gain: 1.04 },
};

export class EngineSynth {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.rpmT = 900; this.loadT = 0; this.cut = false; // targets from the game
    this.rpm = 900; this.load = 0; this.vol = 1; this.volT = 0;
    this.phase = 0; this.seed = 12345; this.boost = 0; this.whistle = 0;
    this.flut = 0; this.bpk = 0; this.fatt = 0; this.fph = 0; this.fnz = 0; this.scp = 0; this.wlp = 0; this.fsm = 0; // lift-off flutter, supercharger phase
    this.pulses = new Float32Array(64 * 4); this.np = 0; // [bank, t, dur, amp]
    const maxDelay = Math.ceil(sampleRate * 0.03);
    this.hdr = [new Float32Array(maxDelay), new Float32Array(maxDelay)]; this.hi = [0, 0]; this.hlp = [0, 0];
    this.tl = new Float32Array(maxDelay); this.ti = 0; this.tlp = 0;
    this.m1 = 0; this.m2 = 0; this.l1 = 0; this.dcx = 0; this.dcy = 0; this.nz = 0; this.sw = 1; this.next = null; this.p = null;
    this.env = AGC_T2; this.agc = 1; this.agcT = 1; this.lift = 0;
    this.setProfile(ENGINES.i4);
  }
  // switching engines: fade out ~8 ms, swap and clear the pipes, fade back in (no clicks)
  setProfile(p) { if (this.p) this.next = p; else this.applyProfile(p); }
  applyProfile(p) {
    this.p = p; this.next = null;
    this.hdr[0].fill(0); this.hdr[1].fill(0); this.tl.fill(0); this.np = 0;
    this.hlp = [0, 0]; this.tlp = 0; this.m1 = this.m2 = this.l1 = this.dcx = this.dcy = 0;
    this.boost = this.whistle = this.flut = this.bpk = this.fatt = this.fph = this.fnz = this.scp = this.wlp = this.fsm = 0;
    const d = (L) => Math.max(2, Math.min(this.hdr[0].length - 1, Math.round(((2 * L) / C_EXHAUST) * this.sr)));
    this.hd = [d(p.header[0]), d(p.header[1])];
    this.td = d(p.tail);
  }
  set(rpm, load, cut, vol) {
    if (!(Number.isFinite(rpm) && Number.isFinite(load) && Number.isFinite(vol))) return;
    this.rpmT = Math.max(0, rpm); this.loadT = Math.min(1, Math.max(0, load)); this.cut = !!cut; this.volT = vol;
  }
  rand() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  trigger(bank, amp, dps, pop) {
    if (this.np >= 64) return;
    const o = this.np++ * 4, interval = 720 / this.p.cyl;
    this.pulses[o] = bank; this.pulses[o + 1] = 0;
    this.pulses[o + 2] = Math.max(2, ((pop ? 0.25 : this.p.pulse) * interval) / dps); // samples
    this.pulses[o + 3] = amp;
  }

  render(out) {
    if (this.next && this.sw <= 0) this.applyProfile(this.next);
    const p = this.p, n = out.length, sr = this.sr, fire = p.fire, swK = 1 / (0.008 * sr), pop = p.pop || 1;
    const kS = 1 - Math.exp(-1 / (0.012 * sr)); // ~12 ms parameter smoothing
    const mufA = 1 - Math.exp((-2 * Math.PI * p.muffler) / sr), lisA = 1 - Math.exp((-2 * Math.PI * 5000) / sr), kEnv = 1 - Math.exp(-1 / (0.15 * sr));
    for (let s = 0; s < n; s++) {
      this.rpm += (this.rpmT - this.rpm) * kS;
      this.load += (this.loadT - this.load) * kS;
      this.vol += (this.volT - this.vol) * kS;
      this.lift = this.load < 0.05 ? this.lift + 1 / sr : 0;
      if (this.next) { this.sw -= swK; if (this.sw <= 0) { this.sw = 0; for (; s < n; s++) out[s] = 0; return; } }
      else if (this.sw < 1) this.sw = Math.min(1, this.sw + swK);
      const dps = (this.rpm / 60) * 360 / sr; // crank degrees per sample
      const prev = this.phase;
      this.phase += dps;
      const wrapped = this.phase >= 720;
      if (wrapped) this.phase -= 720;
      // firing events crossed during this sample
      for (let c = 0; c < fire.length; c++) {
        const a = fire[c];
        if ((!wrapped && prev < a && this.phase >= a) || (wrapped && (a > prev || a <= this.phase))) {
          const rpmF = this.rpm / p.redline, flow = Math.pow(Math.max(0.1, rpmF), 0.75);
          // limiter / shift cut: unburnt charge lights in the hot pipe now and then
          if (this.cut) { if (this.rand() < Math.min(0.6, 0.15 * pop)) this.trigger(p.bank[c], (0.5 + 0.4 * this.rand()) * flow, dps, true); continue; }
          // combustion variability (cam overlap makes idle lumpy)
          const varA = 1 + (this.rand() - 0.5) * 2 * (p.lope * (1.4 - rpmF) + 0.03);
          // blowdown pressure ~ manifold filling; exhaust flow (and SPL) grows with rpm
          const amp = (0.1 + 0.9 * Math.pow(this.load, 1.6)) * flow * varA;
          // overrun: unburnt fuel pops in the pipe after a lift at high rpm, ~10/s fading as the pipe cools
          if (this.load < 0.05 && rpmF > 0.45 && this.rand() * this.rpm * p.cyl < 1200 * pop * Math.exp(-this.lift / 0.8)) { this.trigger(p.bank[c], (0.6 + 0.4 * this.rand()) * flow, dps, true); continue; }
          this.trigger(p.bank[c], amp, dps, false);
        }
      }
      // sum active pulses per bank (half-sine squared blowdown + turbulent noise)
      let x0 = 0, x1 = 0;
      for (let i = 0; i < this.np; ) {
        const o = i * 4;
        const t = this.pulses[o + 1] / this.pulses[o + 2];
        if (t >= 1) { // remove
          const last = --this.np * 4;
          for (let k = 0; k < 4; k++) this.pulses[o + k] = this.pulses[last + k];
          continue;
        }
        const sn = Math.sin(Math.PI * t);
        const v = this.pulses[o + 3] * (sn * sn + p.noise * (this.rand() - 0.5) * sn);
        if (this.pulses[o] === 0) x0 += v; else x1 += v;
        this.pulses[o + 1]++;
        i++;
      }
      // headers: one waveguide per bank, lossy (low-passed) reflection
      let ysum = 0;
      for (let b = 0; b < 2; b++) {
        const buf = this.hdr[b], len = buf.length;
        let ri = this.hi[b] - this.hd[b]; if (ri < 0) ri += len;
        this.hlp[b] += (buf[ri] - this.hlp[b]) * 0.5;
        const y = (b ? x1 : x0) + p.refl * this.hlp[b];
        buf[this.hi[b]] = y;
        this.hi[b] = (this.hi[b] + 1) % len;
        ysum += y;
      }
      // collector -> tailpipe waveguide
      {
        const buf = this.tl, len = buf.length;
        let ri = this.ti - this.td; if (ri < 0) ri += len;
        this.tlp += (buf[ri] - this.tlp) * 0.35;
        const z = ysum * 0.5 + p.refl * 0.8 * this.tlp;
        buf[this.ti] = z; this.ti = (this.ti + 1) % len;
        ysum = z;
      }
      // muffler: 2-pole low-pass, opens up a little with load
      const a = mufA * (0.75 + 0.35 * this.load);
      this.m1 += (ysum - this.m1) * a;
      this.m2 += (this.m1 - this.m2) * a;
      let o = this.m2;
      // intake / mechanical hiss under load
      this.nz += (this.rand() - 0.5 - this.nz) * 0.2;
      o += this.nz * 0.06 * this.load;
      // turbo: boost spools with load*rpm, whistle pitch follows shaft speed
      if (p.turbo) {
        this.boost += (this.load * Math.min(1, this.rpm / p.redline + 0.2) - this.boost) * 0.00008 * (this.load > this.boost ? 1 : 3);
        const wh = p.whis || [1500, 4000];
        this.whistle += (2 * Math.PI * (wh[0] + wh[1] * this.boost)) / sr;
        if (this.whistle > 6.2832) this.whistle -= 6.2832;
        // soft whistle: sine + a little 2nd harmonic through a one-pole low-pass, well under the engine note
        this.wlp += ((Math.sin(this.whistle) + 0.25 * Math.sin(2 * this.whistle)) - this.wlp) * 0.18;
        o += this.wlp * this.boost * 0.0105 * p.turbo;
        // lift-off with boost: blow-off valve whoosh, or compressor-surge flutter (chat Hz) as it decays.
        // Not on ignition cuts (limiter / paddle shifts keep the throttle open).
        if (p.flut) {
          this.bpk = Math.max(this.boost, this.bpk * 0.99998); // recent boost peak (the boost itself decays as fast as the throttle)
          if (this.load < 0.3 && this.boost > 0.2 && this.boost > this.load * 1.2 && this.bpk > 0.5 && !this.cut && this.flut < 0.02) { this.flut = this.bpk * p.flut; this.fatt = 0; this.fph = 0; }
          if (this.flut > 0.0005) {
            this.flut *= p.chat ? 0.99991 : 0.9998; this.fatt += (1 - this.fatt) * 0.01;
            const w = this.rand() - 0.5; this.fnz += (w - this.fnz) * 0.3;
            let g = 1;
            if (p.chat) { this.fph += (2 * Math.PI * p.chat * (0.5 + this.flut)) / sr; g = Math.max(0, Math.sin(this.fph)); g *= g; }
            this.fsm += ((w - this.fnz) - this.fsm) * 0.7; // gentler, slightly dulled burst
            o += this.fsm * g * this.flut * this.fatt * 0.24;
          }
        }
      }
      // supercharger: whine locked to crank speed (rotor lobes x belt ratio), swells with throttle
      if (p.sc) {
        this.scp += (2 * Math.PI * (this.rpm / 60) * p.scr) / sr; if (this.scp > 6.2832) this.scp -= 6.2832;
        o += (Math.sin(this.scp) + 0.4 * Math.sin(2 * this.scp + 0.7) + 0.15 * Math.sin(3 * this.scp)) * p.sc * 0.65 * (0.12 + 0.88 * this.load) * Math.min(1, this.rpm / p.redline + 0.2);
      }
      // listener: camera behind the car, a few meters away -> air/mic roll-off of the harsh top end
      this.l1 += (o - this.l1) * lisA;
      // DC blocker, gentle saturation, loudness trim, then a soft ceiling at 0.9 (never hard clips)
      const dc = this.l1 - this.dcx + 0.995 * this.dcy; this.dcx = this.l1; this.dcy = dc;
      let y = (Math.tanh(dc * p.drive) / p.drive) * p.gain;
      // broadcast-style slow compression (~1.7:1): idle stays audible, full-throttle F1 doesn't blast
      this.env += (y * y - this.env) * kEnv;
      if ((s & 63) === 0) this.agcT = Math.min(3.5, Math.max(0.5, Math.pow((this.env + 1e-9) / AGC_T2, -0.2)));
      this.agc += (this.agcT - this.agc) * 0.002;
      y *= this.agc;
      out[s] = 0.9 * Math.tanh(y / 0.9) * this.vol * this.sw;
    }
  }
}
