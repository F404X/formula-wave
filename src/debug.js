// DEV ONLY: loaded only with ?debug. Overlay, autopilot (T), time warp (+/-), test hooks.
// ?debug&auto     -> autopilot on
// ?debug&bench    -> runs every car for 2 laps at high warp, results in window.__bench and console
import { createAutopilot, createEndlessPilot } from './autopilot.js';
import { fmtTime } from './timing.js';

export function attach(g) {
  window.__game = g;
  const params = new URLSearchParams(location.search);
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:9;margin:0;padding:6px 8px;background:rgba(0,0,0,.75);color:#0f0;font:11px monospace;pointer-events:none;white-space:pre';
  document.body.appendChild(box);
  const laps = [];

  // endless maps get a follower that reads the road ahead on the fly; cap = max speed in m/s (tests)
  const setAuto = (on, cap) => { g.debug.autopilot = on ? (g.track.endless ? createEndlessPilot(g.track, g.carDef.stats, cap) : createAutopilot(g.track, g.carDef.stats)) : null; };
  g.setAuto = setAuto;
  g.debug.onLap = (e) => { laps.push(`${g.carDef.name} ${fmtTime(e.time)}${e.valid ? '' : ' (inv)'}`); console.log('[lap]', g.carDef.id, e.time.toFixed(3), e.valid); };

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyT') setAuto(!g.debug.autopilot);
    if (e.code === 'Equal' || e.code === 'NumpadAdd') g.debug.warp = Math.min(16, g.debug.warp * 2);
    if (e.code === 'Minus' || e.code === 'NumpadSubtract') g.debug.warp = Math.max(1, g.debug.warp / 2);
  });

  setInterval(() => {
    const c = g.car, r = g.render();
    box.textContent = `fps ${g.fps.toFixed(0)}  scale ${g.scale.toFixed(2)}  warp x${g.debug.warp}  auto ${g.debug.autopilot ? 'ON' : 'off'} (T)
calls ${r.calls}  tris ${r.triangles}  particles ${g.particles.total()}
idx ${c.idx}  d ${c.d.toFixed(1)}  v ${(c.speed * 3.6).toFixed(0)} km/h  grass ${c.onGrass}  cp ${g.timer.nextCp}/${g.track.checkpoints.length}
${laps.slice(-6).join('\n')}`;
  }, 250);

  if (params.has('auto')) setAuto(true);
  if (params.has('bench')) bench();

  async function bench() {
    const out = [];
    for (const def of g.CARS) {
      g.selectCar(def.id);
      g.startRace(); g.skipCountdown();
      setAuto(true);
      g.debug.warp = +params.get('warp') || 8;
      const times = [];
      await new Promise((res) => { g.debug.onLap = (e) => { times.push(e); if (times.length >= 2) res(); }; });
      out.push({ car: def.id, standing: +times[0].time.toFixed(3), flying: +times[1].time.toFixed(3), valid: times.every((e) => e.valid) });
      console.log('[bench]', JSON.stringify(out[out.length - 1]));
    }
    setAuto(false); g.debug.warp = 1;
    window.__bench = out;
  }
}
