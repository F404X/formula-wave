// Engine + driveline model for the sound and the HUD (physics stays arcade).
// The crank is a flywheel: rpm' = rev*torque(rpm)*manifold - fall*friction(rpm) - clutch.
// manifold = air in the intake (lags the throttle), so revs build up instead of jumping.
// Auto clutch: slips at launch/standstill (centrifugal-style engagement around the launch rpm),
// locks once the gearbox side catches up; shifts cut ignition and resync through the clutch.
import { ENGINES } from './engineSynth.js';

export const GEARBOXES = {
  f1: [2.95, 2.3, 1.9, 1.62, 1.42, 1.27, 1.15, 1.05],
  dct7: [3.13, 2.18, 1.69, 1.36, 1.13, 0.95, 0.8],
  m6: [3.82, 2.2, 1.52, 1.22, 1.0, 0.82],
  m5: [3.42, 2.0, 1.4, 1.0, 0.78],            // classic 5-speed
  m4: [2.52, 1.88, 1.46, 1.0],                // 60s 4-speed, big gaps between gears
  seq6: [2.92, 2.05, 1.58, 1.28, 1.08, 0.93], // sequential dog box, quickshift
  dct8: [3.8, 2.4, 1.72, 1.34, 1.08, 0.9, 0.75, 0.62],
  amt7: [3.91, 2.44, 1.81, 1.46, 1.19, 0.97, 0.84], // single-clutch robotised: slow, jerky shifts
  at8: [4.7, 3.14, 2.11, 1.67, 1.29, 1.0, 0.84, 0.67], // torque-converter automatic
};
// shift = torque interruption s (paddle boxes cut ignition with the throttle open, a manual lifts),
// sync = clutch/dog resync time constant s, clutch = launch engagement ramp s
const SHIFT = { f1: { shift: 0.03, sync: 0.02, clutch: 0.35 }, dct7: { shift: 0.06, sync: 0.04, clutch: 0.5 }, m6: { shift: 0.22, sync: 0.09, clutch: 0.7, lift: true },
  m5: { shift: 0.25, sync: 0.1, clutch: 0.7, lift: true }, m4: { shift: 0.3, sync: 0.12, clutch: 0.8, lift: true },
  seq6: { shift: 0.035, sync: 0.02, clutch: 0.4 }, dct8: { shift: 0.045, sync: 0.03, clutch: 0.45 },
  amt7: { shift: 0.11, sync: 0.05, clutch: 0.5 }, at8: { shift: 0.1, sync: 0.06, clutch: 0.45 } };
const LOCK_TAU = 0.03; // driveline compliance when locked
const SLIP_PROTECT = 1.5; // s of stalled clutch slip before the ECU pulls torque (wall push)

export function createDrivetrain() {
  const d = { gear: 1, rpm: 900, load: 0, cut: false, limCut: false, shiftT: 0, blip: 0, eng: ENGINES.i4, ratios: GEARBOXES.m6, sh: SHIFT.m6, final: 3.5, r: 0.33,
    man: 0, locked: false, engT: 0, stallT: 0, prevEngaged: false };

  // final drive chosen so top speed sits at ~97% of redline in top gear (keeps gearing realistic)
  d.setCar = (def) => {
    d.eng = ENGINES[def.engine]; d.ratios = GEARBOXES[def.gearbox]; d.sh = SHIFT[def.gearbox]; d.r = def.wheelR;
    d.final = (d.eng.redline * 0.97 * 2 * Math.PI * d.r) / (60 * def.stats.vmax * d.ratios[d.ratios.length - 1]);
    d.reset();
  };
  d.reset = () => { d.gear = 1; d.rpm = d.eng.idle; d.cut = d.limCut = false; d.shiftT = 0; d.blip = 0; d.load = 0; d.man = idleAir(d.eng, d.eng.idle); d.locked = false; d.engT = 0; d.stallT = 0; d.prevEngaged = false; };
  const rpmAt = (v, g) => (Math.abs(v) / d.r) * (60 / (2 * Math.PI)) * d.ratios[g - 1] * d.final;
  const torque = (e, x) => { const w = (x - e.peak) / Math.max(e.peak, 1 - e.peak); return Math.max(0.3, 1 - 0.6 * w * w); };
  const fric = (x) => 0.45 + 0.55 * x * x; // mechanical + pumping losses
  // idle valve: exactly balances friction at idle, plus proportional correction (no stalls)
  function idleAir(e, rpm) {
    const xi = e.idle / e.redline;
    return Math.min(1, Math.max(0, (e.fall * fric(xi)) / (e.rev * torque(e, xi)) + (3 * (e.idle - rpm)) / e.idle));
  }

  // v = forward speed m/s, throttle 0..1, engaged = car can move (race running), grass = wheel slip
  d.update = (v, throttle, dt, engaged, grass) => {
    const e = d.eng, top = d.ratios.length;
    if (!(dt > 0)) return d;
    v = Number.isFinite(v) ? v : 0; throttle = Math.min(1, Math.max(0, throttle || 0));
    if (engaged && !d.prevEngaged) { d.engT = 0; d.locked = false; }
    d.prevEngaged = engaged; d.engT += dt;
    if (v < -0.5) d.gear = 1; // reverse uses first-gear ratio
    // automatic gearbox (only while driving); with the clutch open just pick the gear that fits
    if (engaged && !d.locked) { d.gear = 1; while (d.gear < top && rpmAt(v, d.gear) > e.redline * 0.9) d.gear++; }
    if (engaged && d.shiftT <= 0) {
      if (d.gear < top && rpmAt(v, d.gear) > e.redline * (throttle > 0.5 ? 0.96 : 0.7)) { d.gear++; d.shiftT = d.sh.shift; }
      else if (d.gear > 1 && rpmAt(v, d.gear - 1) < e.redline * (throttle > 0.5 ? 0.88 : 0.6)) { d.gear--; d.shiftT = d.sh.shift * 0.8; d.blip = d.shiftT; }
    }
    d.shiftT -= dt; d.blip -= dt;
    // wheelspin: launch and grass let the driven wheels run ahead of the car
    const spin = engaged ? throttle * ((grass ? 0.25 : 0) + 0.15 * Math.max(0, 1 - Math.abs(v) / 12)) : 0;
    const wheel = rpmAt(v, d.gear) * (1 + spin);
    // throttle seen by the engine: launch-rev governor while held (countdown), clutch protection, shift cut / blip
    let thr = throttle;
    if (!engaged) thr *= Math.min(1, Math.max(0, (e.launch * 1.02 - d.rpm) / (e.launch * 0.05)));
    d.stallT = engaged && !d.locked && throttle > 0.3 && Math.abs(v) < 1.5 ? d.stallT + dt : Math.max(0, d.stallT - dt * 2);
    const protect = d.stallT > SLIP_PROTECT ? Math.max(0.5, 1 - (d.stallT - SLIP_PROTECT)) : 1; // pull torque, ease the clutch
    thr *= protect;
    const shiftCut = d.shiftT > 0 && d.blip <= 0 && !d.sh.lift;
    if (d.shiftT > 0 && !shiftCut) thr = d.blip > 0 ? 0.6 : 0;
    // intake manifold fills/empties with a lag (throttle bodies + plenum)
    const target = Math.max(thr, idleAir(e, d.rpm));
    d.man += (target - d.man) * (1 - Math.exp(-dt / (target > d.man ? e.man : e.man * 0.6)));
    const x = d.rpm / e.redline, fire = d.limCut || shiftCut ? 0 : 1;
    let acc = e.rev * torque(e, x) * d.man * fire - e.fall * fric(x); // rpm/s with the clutch open
    if (engaged && d.locked && wheel < e.idle * 0.85) d.locked = false; // too slow for this gear: clutch opens
    if (engaged && d.locked) {
      d.rpm += (Math.max(wheel, e.idle * 0.85) - d.rpm) * (1 - Math.exp(-dt / (d.shiftT > -0.02 ? d.sh.sync : LOCK_TAU)));
    } else {
      if (engaged) { // slipping clutch: engagement grows with engine rpm and with time since GO
        const lo = e.idle + 0.45 * (e.launch - e.idle);
        const eng = protect * Math.min(1, d.engT / d.sh.clutch) * Math.min(1, Math.max(0, (d.rpm - lo) / (e.launch - lo)));
        acc -= e.rev * eng * Math.sign(d.rpm - wheel);
      }
      d.rpm += acc * dt;
      if (engaged && wheel > e.idle && d.rpm - wheel < e.redline * 0.03) d.locked = true; // caught up (or car drives the engine)
    }
    d.rpm = Math.min(e.limiter + 150, Math.max(e.idle * 0.8, d.rpm));
    // rev limiter: ignition cut with hysteresis ("bang off it")
    if (d.rpm >= e.limiter) d.limCut = true;
    else if (d.limCut && d.rpm < e.limiter - e.redline * 0.015) d.limCut = false;
    d.cut = d.limCut || shiftCut;
    d.load = d.cut ? 0 : d.man;
    return d;
  };
  return d;
}
