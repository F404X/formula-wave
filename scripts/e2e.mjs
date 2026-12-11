// End-to-end checks with Playwright (uses the installed Edge/Chrome, no browser download).
// Needs `npm run build && npm run preview` running. usage: node scripts/e2e.mjs [baseURL]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:4173/';
const CHANNEL = process.env.PW_CHANNEL || 'msedge';
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ channel: CHANNEL, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
// E2E_ONLY=endless runs just the endless-map block (section 6)
const ONLY = process.env.E2E_ONLY;
const results = [];
const problems = [];
const check = (name, ok, info = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); if (!ok) process.exitCode = 1; };

async function open(viewport, opts = {}, query = '?debug') {
  const ctx = await browser.newContext({ viewport, ...opts });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await p.goto(BASE + query);
  await p.waitForFunction(() => window.__game || !location.search.includes('debug'));
  await p.waitForTimeout(400);
  return { ctx, p };
}
const hideOverlay = (p) => p.evaluate(() => document.querySelectorAll('pre').forEach((e) => (e.style.display = 'none')));
const race = async (p, auto = true) => {
  await p.evaluate((a) => { __game.startRace(); __game.skipCountdown(); __game.setAuto(a); }, auto);
  await p.waitForFunction(() => __game.mode === 'race');
};
const steps = (p, ms) => p.waitForTimeout(ms);

// ---------- 1. screenshots in 3 viewports ----------
const VIEWS = [
  ['desktop', { width: 1280, height: 720 }, {}],
  ['portrait', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 1 }],
  ['landscape', { width: 844, height: 390 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 1 }],
];
for (const [name, vp, opts] of ONLY ? [] : VIEWS) {
  const { ctx, p } = await open(vp, opts);
  await hideOverlay(p);
  await p.screenshot({ path: `shots/${name}-menu.png` });
  await race(p, true);
  await steps(p, 7000);
  await p.screenshot({ path: `shots/${name}-race.png` });
  // HUD + touch controls inside the viewport and not overlapping each other
  const layout = await p.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e || e.offsetParent === null && getComputedStyle(e).position !== 'fixed') return null; const b = e.getBoundingClientRect(); return b.width ? b : null; };
    const items = ['.hud-l', '.hud-c', '.hud-r', '#h-speed', '[data-ctl=left]', '[data-ctl=right]', '[data-ctl=gas]', '[data-ctl=brake]', '[data-ctl=stick]'].map((s) => [s, r(s)]).filter(([, b]) => b);
    const W = innerWidth, H = innerHeight, out = [];
    for (const [s, b] of items) if (b.left < 0 || b.top < 0 || b.right > W + 0.5 || b.bottom > H + 0.5) out.push(`${s} outside`);
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const [a, A] = items[i], [c, B] = items[j];
      if (A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom) out.push(`${a} overlaps ${c}`);
    }
    const touch = [...document.querySelectorAll('[data-ctl]')].map((e) => e.getBoundingClientRect()).filter((b) => b.width);
    const canvas = document.getElementById('view');
    return { out, n: items.length, minTouch: touch.length ? Math.min(...touch.map((b) => Math.min(b.width, b.height))) : null, internal: [canvas.width, canvas.height], css: [innerWidth, innerHeight] };
  });
  check(`${name}: HUD/touch inside viewport, no overlaps`, layout.out.length === 0, layout.out.join('; ') || `${layout.n} elements`);
  if (opts.hasTouch) check(`${name}: touch buttons >= 56px`, layout.minTouch >= 56, `min ${layout.minTouch?.toFixed(0)}px`);
  check(`${name}: pixelated internal resolution`, layout.internal[0] < layout.css[0] * 0.5, `${layout.internal} for ${layout.css}`);
  await p.evaluate(() => __game.goGarage());
  await steps(p, 800);
  await p.screenshot({ path: `shots/${name}-garage.png` });
  await ctx.close();
}

// ---------- 2. physics / rules ----------
if (!ONLY) {
  const { ctx, p } = await open({ width: 1280, height: 720 });
  await race(p, false);
  // grass vs asphalt: coast 1 s at 60 m/s
  const coast = (off) => p.evaluate(async (off) => {
    const g = __game, c = g.car, tr = g.track, i = 300;
    const nx = -tr.tz[i], nz = tr.tx[i];
    c.x = tr.px[i] + nx * off; c.z = tr.pz[i] + nz * off; c.yaw = Math.atan2(tr.tx[i], tr.tz[i]);
    c.vx = tr.tx[i] * 60; c.vz = tr.tz[i] * 60; c.idx = i; c.yawRate = 0;
    await new Promise((r) => setTimeout(r, 1000));
    return c.speed;
  }, off);
  const vRoad = await coast(0), vGrass = await coast(11);
  check('off-track (grass) slows strongly', vGrass < vRoad * 0.6, `after 1 s: asphalt ${vRoad.toFixed(1)} m/s, grass ${vGrass.toFixed(1)} m/s`);

  // barrier: drive into the wall at 45 m/s, 35° angle
  const wall = await p.evaluate(async () => {
    const g = __game, c = g.car, tr = g.track, i = 600, B = 16;
    const h = Math.atan2(tr.tx[i], tr.tz[i]) - 0.6; // aim right (towards +d)
    c.x = tr.px[i]; c.z = tr.pz[i]; c.yaw = h; c.vx = Math.sin(h) * 45; c.vz = Math.cos(h) * 45; c.idx = i; c.yawRate = 0;
    let maxD = 0, hits = 0;
    const t0 = performance.now();
    await new Promise((r) => { const f = () => { maxD = Math.max(maxD, Math.abs(c.d)); if (c.hit) hits++; performance.now() - t0 < 1200 ? requestAnimationFrame(f) : r(); }; f(); });
    return { maxD, speed: c.speed, d: c.d, B };
  });
  check('barrier contains the car and slows it', wall.maxD <= wall.B - 0.9 && wall.speed < 42, `max |d| ${wall.maxD.toFixed(2)} (limit ${wall.B - 1}), speed after ${wall.speed.toFixed(1)} m/s`);
  check('car is not stuck to the barrier (keeps sliding)', wall.speed > 8, `speed ${wall.speed.toFixed(1)} m/s, d ${wall.d.toFixed(1)}`);

  // checkpoint skip invalidates the lap
  await race(p, true);
  await steps(p, 1500);
  const skip = await p.evaluate(async () => {
    const g = __game, c = g.car, tr = g.track, i = Math.floor(tr.n * 0.92);
    let lap = null; g.debug.onLap = (e) => { lap = e; };
    c.x = tr.px[i]; c.z = tr.pz[i]; c.yaw = Math.atan2(tr.tx[i], tr.tz[i]); // teleport past most checkpoints
    g.debug.warp = 8;
    await new Promise((r) => { const f = () => (lap ? r() : requestAnimationFrame(f)); f(); });
    g.debug.warp = 1;
    return { valid: lap.valid, flag: document.getElementById('toast').textContent };
  });
  check('skipping checkpoints invalidates the lap', skip.valid === false, `toast "${skip.flag}"`);

  // full clean lap with autopilot is valid and saved
  await race(p, true);
  const clean = await p.evaluate(async () => {
    const g = __game; let lap = null; g.debug.onLap = (e) => { lap = e; };
    g.debug.warp = 8;
    await new Promise((r) => { const f = () => (lap ? r() : requestAnimationFrame(f)); f(); });
    g.debug.warp = 1;
    return { valid: lap.valid, time: lap.time, best: g.best.time };
  });
  check('clean lap is valid and becomes best', clean.valid && Math.abs(clean.best - clean.time) < 0.01, `lap ${clean.time.toFixed(3)} s`);

  // restart
  await steps(p, 1500);
  await p.keyboard.press('KeyR');
  await steps(p, 100);
  const rs = await p.evaluate(() => ({ mode: __game.mode, t: __game.timer.time, idx: __game.car.idx, v: __game.car.speed }));
  check('R restarts the lap (countdown, timer 0, car on grid)', rs.mode === 'countdown' && rs.t === 0 && rs.idx === 4 && rs.v === 0, JSON.stringify(rs));

  // pause
  await p.evaluate(() => __game.skipCountdown());
  await steps(p, 200);
  await p.keyboard.press('Escape');
  const t1 = await p.evaluate(() => __game.timer.time);
  await steps(p, 500);
  const t2 = await p.evaluate(() => ({ t: __game.timer.time, mode: __game.mode, vis: !document.getElementById('pause').classList.contains('hidden') }));
  check('Esc pauses (timer frozen, menu shown)', t2.t === t1 && t2.mode === 'paused' && t2.vis);
  await p.keyboard.press('Escape');

  // trails: none => only dust/smoke, each trail emits and keeps fps
  const tr = await p.evaluate(async () => {
    const g = __game, out = {};
    for (const id of ['none', 'fire', 'rainbow', 'sparkles', 'neon', 'ice', 'electric', 'bubbles', 'hearts']) {
      g.settings.trail = id;
      g.startRace(); g.skipCountdown(); g.setAuto(true);
      await new Promise((r) => setTimeout(r, 2500));
      const p = g.particles.pools;
      out[id] = { cube: p.cube.count, oct: p.oct.count, ico: p.ico.count, heart: p.heart.count, fps: Math.round(g.fps) };
    }
    g.settings.trail = 'none';
    return out;
  });
  check('trail "none": no particles on clean asphalt driving', Object.values(tr.none).slice(0, 4).every((v) => v === 0), JSON.stringify(tr.none));
  for (const [id, v] of Object.entries(tr)) if (id !== 'none') check(`trail "${id}" emits, fps ok`, v.cube + v.oct + v.ico + v.heart > 10 && v.fps >= 50, JSON.stringify(v));

  // dust on grass appears even with no trail
  const dust = await p.evaluate(async () => {
    const g = __game, c = g.car, tr = g.track, i = 300;
    g.setAuto(false); g.startRace(); g.skipCountdown();
    await new Promise((r) => setTimeout(r, 100));
    c.x = tr.px[i] - tr.tz[i] * 11; c.z = tr.pz[i] + tr.tx[i] * 11; c.idx = i; c.yaw = Math.atan2(tr.tx[i], tr.tz[i]); c.vx = tr.tx[i] * 40; c.vz = tr.tz[i] * 40;
    await new Promise((r) => setTimeout(r, 400));
    return g.particles.pools.cube.count;
  });
  check('dust appears on grass with trail "none"', dust > 5, `${dust} particles`);

  // leak check: GPU resources stable after switching cars / restarting many times
  const leak = await p.evaluate(async () => {
    const g = __game, before = { ...g.renderer.info.memory };
    for (let k = 0; k < 24; k++) { g.selectCar(g.CARS[k % g.CARS.length].id); g.startRace(); await new Promise((r) => requestAnimationFrame(r)); }
    g.selectCar('falcao');
    await new Promise((r) => setTimeout(r, 300));
    return { before, after: { ...g.renderer.info.memory } };
  });
  check('no GPU geometry leak after 24 car switches/restarts', leak.after.geometries <= leak.before.geometries + 1, `${JSON.stringify(leak.before)} -> ${JSON.stringify(leak.after)}`);

  const heap = await p.evaluate(async () => {
    const g = __game; g.startRace(); g.skipCountdown(); g.setAuto(true);
    await new Promise((r) => setTimeout(r, 2000));
    gc(); const m0 = performance.memory?.usedJSHeapSize || 0;
    await new Promise((r) => setTimeout(r, 8000));
    gc(); return [m0, performance.memory?.usedJSHeapSize || 0];
  });
  check('JS heap stable while racing (8 s)', heap[1] - heap[0] < 1e6, `${(heap[0] / 1e6).toFixed(1)} MB -> ${(heap[1] / 1e6).toFixed(1)} MB`);

  // resize handling
  await p.setViewportSize({ width: 700, height: 900 });
  await steps(p, 300);
  const rz = await p.evaluate(() => { const c = document.getElementById('view'); return [c.width, c.height, innerWidth, innerHeight, __game.scale]; });
  check('resize updates internal resolution', rz[0] === Math.floor(rz[2] * rz[4]) && rz[1] === Math.floor(rz[3] * rz[4]), JSON.stringify(rz));
  await ctx.close();
}

// ---------- 3. persistence (UI clicks + reload) ----------
if (!ONLY) {
  const { ctx, p } = await open({ width: 1280, height: 720 }, {}, '');
  await p.click('#m-garage');
  await p.click('#g-next');
  await p.click('#g-c1 [data-c="#2357d9"]');
  await p.click('#g-trails [data-t="fire"]');
  await p.click('#g-back');
  await p.click('#m-options');
  await p.click('#o-lang [data-v="en"]');
  await p.click('#o-ghost');
  await p.click('#o-back');
  await p.reload();
  await p.waitForTimeout(500);
  await p.click('#m-garage');
  const st = await p.evaluate(() => ({
    car: document.getElementById('g-name').textContent,
    color: document.querySelector('#g-c1 .on')?.dataset.c,
    trail: document.querySelector('#g-trails .on')?.dataset.t,
    play: document.getElementById('g-play').textContent,
    settings: JSON.parse(localStorage.getItem('pxf1.settings')),
  }));
  check('car/color/trail/lang/ghost persist after reload', st.car === 'Raio' && st.color === '#2357d9' && st.trail === 'fire' && st.play === 'Race' && st.settings.ghost === true, JSON.stringify({ ...st, settings: undefined }));
  await ctx.close();
}
if (!ONLY) {
  // best lap persists (per car) after reload, ghost replays
  const { ctx, p } = await open({ width: 1280, height: 720 });
  await race(p, true);
  await p.evaluate(async () => { const g = __game; let done = false; g.debug.onLap = () => (done = true); g.debug.warp = 8; await new Promise((r) => { const f = () => (done ? r() : requestAnimationFrame(f)); f(); }); g.debug.warp = 1; });
  const t = await p.evaluate(() => __game.best.time);
  await p.reload();
  await p.waitForFunction(() => window.__game);
  const t2 = await p.evaluate(() => ({ best: __game.best.time, menu: document.getElementById('m-best').textContent, ghost: __game.ghostData?.length }));
  check('best lap + ghost persist per car after reload', t2.best === t && t2.ghost > 1000, JSON.stringify(t2));
  const gv = await p.evaluate(async () => { const g = __game; g.settings.ghost = true; g.startRace(); g.skipCountdown(); g.setAuto(true); await new Promise((r) => setTimeout(r, 1500)); const v = g.ghostVisible; g.settings.ghost = false; await new Promise((r) => setTimeout(r, 100)); return [v, g.ghostVisible]; });
  await p.screenshot({ path: 'shots/ghost.png' });
  check('ghost shows only when enabled', gv[0] === true && gv[1] === false, JSON.stringify(gv));
  await ctx.close();
}

// ---------- 4a. touch joystick: stick + gas held together (two touch points) ----------
for (const [name, vp] of ONLY ? [] : [['portrait', { width: 390, height: 844 }], ['landscape', { width: 844, height: 390 }]]) {
  const { ctx, p } = await open(vp, { isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await p.evaluate(() => { __game.settings.steerCtl = 'stick'; });
  await race(p, false);
  const lay = await p.evaluate(() => {
    const els = ['.hud-c', '#h-speed', '[data-ctl=stick]', '[data-ctl=gas]', '[data-ctl=brake]'].map((s) => document.querySelector(s).getBoundingClientRect());
    const hit = (A, B) => A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom;
    return { overlap: els.some((A, i) => els.some((B, j) => j > i && hit(A, B))), size: els[2].width, out: els[2].left < 0 || els[2].bottom > innerHeight };
  });
  const cdp = await ctx.newCDPSession(p);
  const mid = async (s) => { const b = await p.locator(s).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; };
  const st = await mid('[data-ctl=stick]'), gas = await mid('[data-ctl=gas]');
  const G = { x: gas.x, y: gas.y, id: 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: st.x, y: st.y, id: 1 }, G] });
  for (let k = 1; k <= 5; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: st.x + st.w * 0.07 * k, y: st.y, id: 1 }, G] });
  await steps(p, 900);
  const a = await p.evaluate(() => ({ steer: __game.input.state.steer, thr: __game.input.state.throttle, carSteer: __game.car.steer, v: __game.car.speed }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: st.x, y: st.y, id: 1 }] }); // lift the stick thumb only
  await steps(p, 100);
  const b = await p.evaluate(() => ({ steer: __game.input.state.steer, thr: __game.input.state.throttle }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [G] });
  check(`${name}: joystick layout (no overlaps, >= 56px)`, !lay.overlap && !lay.out && lay.size >= 56, JSON.stringify(lay));
  check(`${name}: joystick steers while gas is held, recenters on release`, a.steer > 0.99 && a.thr === 1 && a.carSteer > 0.8 && a.v > 10 && b.steer === 0 && b.thr === 1, JSON.stringify({ a, b }));
  await ctx.close();
}

// ---------- 4b. mobile perf indicator: 4x CPU throttle, heaviest trail ----------
if (!ONLY) {
  const { ctx, p } = await open({ width: 844, height: 390 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const r = await p.evaluate(async () => {
    const g = __game; g.settings.trail = 'rainbow'; g.startRace(); g.skipCountdown(); g.setAuto(true);
    await new Promise((res) => setTimeout(res, 9000));
    return { fps: Math.round(g.fps), scale: g.scale, particles: g.particles.total(), calls: g.render().calls };
  });
  check('mobile (4x CPU throttle, rainbow trail) holds ~60 fps', r.fps >= 55, JSON.stringify(r));
  await ctx.close();
}

// ---------- 4. normal mode has no debug/autopilot ----------
if (!ONLY) {
  const { ctx, p } = await open({ width: 1280, height: 720 }, {}, '');
  const scripts = await p.evaluate(() => [...performance.getEntriesByType('resource')].map((r) => r.name).filter((n) => n.endsWith('.js')));
  check('normal mode does not load debug/autopilot chunk', !scripts.some((s) => s.includes('debug')) && (await p.evaluate(() => !window.__game)), scripts.join(', '));
  await ctx.close();
}

// ---------- 5. lap time bench for every car (browser physics) ----------
if (!process.env.SKIP_BENCH && !ONLY) {
  const { ctx, p } = await open({ width: 640, height: 360 }, {}, '?debug&bench&warp=16');
  await p.waitForFunction(() => window.__bench, null, { timeout: 900000 });
  const bench = await p.evaluate(() => window.__bench);
  for (const b of bench) results.push(`BENCH ${b.car.padEnd(8)} standing ${b.standing.toFixed(3)} s  flying ${b.flying.toFixed(3)} s  ${b.valid ? 'valid' : 'INVALID'}`);
  check('every car completes valid autopilot laps', bench.every((b) => b.valid));
  const f = bench.find((b) => b.car === 'falcao');
  check('default car flying lap ~1:30', Math.abs(f.flying - 90) < 2.5, `${f.flying.toFixed(3)} s`);
  await ctx.close();
}

// ---------- 6. endless maps (Serene Forest / Night City): streaming, perf flatness, disposal ----------
for (const id of ['forest', 'city']) {
  const { ctx, p } = await open({ width: 1280, height: 720 });
  const mem = () => p.evaluate(() => ({ ...__game.renderer.info.memory }));
  await p.evaluate((id) => __game.loadTrack(id), id); // visit once first so one-off uploads (car headlight meshes at night) are in the baseline
  await p.waitForTimeout(400);
  await p.evaluate(() => __game.loadTrack('eifel'));
  await p.waitForTimeout(400);
  const base = await mem(); // GPU resources of a normal track, to prove leaving an endless map frees everything
  await p.evaluate((id) => __game.loadTrack(id), id);
  const meta = await p.evaluate(() => ({ endless: __game.track.endless === true, tracks: __game.TRACKS.filter((d) => d.endless).map((d) => d.id) }));
  check(`${id}: endless map (in the track list, no checkpoints/sectors)`, meta.endless && meta.tracks.includes(id));

  // determinism: same seed -> same road; different seed -> different road
  const det = await p.evaluate(() => {
    const t = __game.track, snap = (s) => { t.reset(s); return Array.from(t.px.slice(0, 400)).join(); };
    return [snap(123) === snap(123), snap(123) !== snap(124)];
  });
  check(`${id}: seeded generation is reproducible`, det[0] && det[1], JSON.stringify(det));

  // wall/barrier keeps the car near the road (no autopilot, aimed at the side at speed)
  await race(p, false);
  const wall = await p.evaluate(async () => {
    const g = __game, c = g.car, tr = g.track, i = 120, a = i & (tr.n - 1);
    const h = Math.atan2(tr.tx[a], tr.tz[a]) - 0.5;
    c.x = tr.px[a]; c.z = tr.pz[a]; c.yaw = h; c.vx = Math.sin(h) * 40; c.vz = Math.cos(h) * 40; c.idx = i; c.yawRate = 0;
    let maxD = 0; const t0 = performance.now();
    await new Promise((r) => { const f = () => { maxD = Math.max(maxD, Math.abs(c.d)); performance.now() - t0 < 1200 ? requestAnimationFrame(f) : r(); }; f(); });
    return { maxD, limit: tr.barrier, ok: tr.barrier };
  });
  check(`${id}: barrier/walls keep the car off the scenery`, wall.maxD <= wall.limit - 0.7, `max |d| ${wall.maxD.toFixed(2)} (barrier ${wall.limit})`);

  // drive far at speed: stays on the road, cost stays flat
  await race(p, true);
  const run = await p.evaluate(async () => {
    const g = __game, c = g.car, tr = g.track;
    g.debug.warp = 4;
    const R = { maxD: 0, grass: 0, hits: 0, vmax: 0, ft: [], pts: [], restartsAt: null };
    let next = 400, last = performance.now();
    await new Promise((res) => {
      const f = () => {
        const now = performance.now(); R.ft.push(now - last); last = now;
        const d = tr.distance(c);
        if (d > 5) { R.maxD = Math.max(R.maxD, Math.abs(c.d)); if (c.onGrass) R.grass++; if (c.hit > 0) R.hits++; }
        R.vmax = Math.max(R.vmax, c.speed);
        if (d >= next) {
          next += 400; gc();
          const r = g.render();
          R.pts.push({ km: +(d / 1000).toFixed(2), geom: g.renderer.info.memory.geometries, tex: g.renderer.info.memory.textures, calls: r.calls, tris: r.triangles, heap: performance.memory.usedJSHeapSize, chunks: tr.stats.active, builds: tr.stats.builds });
        }
        if (d >= 3000) res(); else requestAnimationFrame(f);
      };
      f();
    });
    g.debug.warp = 1;
    R.ft.sort((a, b) => a - b);
    R.p95 = R.ft[Math.floor(R.ft.length * 0.95)]; R.max = R.ft[R.ft.length - 1]; delete R.ft;
    R.maxBuildMs = tr.stats.maxBuildMs; R.maxVerts = tr.stats.maxVerts; R.cap = tr.stats.cap; R.dist = tr.distance(c);
    return R;
  });
  const P = run.pts, first = P[1], lastP = P[P.length - 1];
  const rng = (k) => `${Math.min(...P.slice(1).map((q) => q[k]))}..${Math.max(...P.slice(1).map((q) => q[k]))}`;
  results.push(`INFO  ${id}: ${(run.dist / 1000).toFixed(1)} km @ up to ${(run.vmax * 3.6).toFixed(0)} km/h (x4 warp): frame p95 ${run.p95.toFixed(1)} ms, max ${run.max.toFixed(0)} ms; chunk build max ${run.maxBuildMs.toFixed(1)} ms (${run.maxVerts}/${run.cap} verts); geometries ${rng('geom')}, draw calls ${rng('calls')}, triangles ${rng('tris')}, heap ${(first.heap / 1e6).toFixed(1)} -> ${(lastP.heap / 1e6).toFixed(1)} MB, active chunks ${rng('chunks')}, built ${lastP.builds}`);
  check(`${id}: drives 3 km at speed along the generated road`, run.dist >= 3000 && run.vmax * 3.6 > 200 && run.maxD < 4 && run.grass === 0 && run.hits === 0, `max |d| ${run.maxD.toFixed(2)} m, off-road frames ${run.grass}, wall hits ${run.hits}, top ${(run.vmax * 3.6).toFixed(0)} km/h`);
  check(`${id}: streaming cost stays flat (geometries/draw calls/triangles/heap)`,
    Math.max(...P.slice(1).map((q) => q.geom)) === Math.min(...P.slice(1).map((q) => q.geom)) && Math.max(...P.map((q) => q.calls)) - Math.min(...P.map((q) => q.calls)) <= 3
    && Math.max(...P.slice(1).map((q) => q.tris)) < Math.min(...P.slice(1).map((q) => q.tris)) * 1.6 && lastP.heap - first.heap < 3e6 && P.every((q) => q.chunks <= 7) && lastP.builds > 25, JSON.stringify({ first, lastP }));
  check(`${id}: smooth frames while streaming (p95 < 40 ms at x4 warp, chunk build < 12 ms)`, run.p95 < 40 && run.maxBuildMs < 12 && run.maxVerts < run.cap, `p95 ${run.p95.toFixed(1)} ms, build max ${run.maxBuildMs.toFixed(1)} ms`);
  const fps = await p.evaluate(async () => { const g = __game; await new Promise((r) => setTimeout(r, 4500)); return g.fps; });
  check(`${id}: ~60 fps at normal speed`, fps >= 55, `${fps.toFixed(0)} fps`);
  await p.screenshot({ path: `shots/endless-${id}-desktop.png` });

  // 10 restarts (each one regenerates the road): GPU resources constant
  const rs = await p.evaluate(async () => {
    const g = __game, a = { ...g.renderer.info.memory };
    for (let i = 0; i < 10; i++) { g.restart(); g.skipCountdown(); await new Promise((r) => setTimeout(r, 250)); }
    return { a, b: { ...g.renderer.info.memory }, idx: g.car.idx, mode: g.mode, km: g.track.distance(g.car) };
  });
  check(`${id}: 10 restarts keep GPU geometries/textures constant`, rs.b.geometries === rs.a.geometries && rs.b.textures === rs.a.textures, `${JSON.stringify(rs.a)} -> ${JSON.stringify(rs.b)}`);
  check(`${id}: restart regenerates from the start`, rs.km < 60 && rs.idx < 60, `idx ${rs.idx}`);
  // no lap UI
  const hud = await p.evaluate(() => { const v = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }; return { lap: v('.hud-l .lbl'), sectors: v('.hud-c'), times: v('.hud-r .times'), delta: v('#h-delta'), mini: v('#minimap'), km: document.getElementById('h-time').textContent }; });
  check(`${id}: HUD has no lap/sector/best/last/delta, shows km`, !hud.lap && !hud.sectors && !hud.times && !hud.delta && /km$/.test(hud.km), JSON.stringify(hud));
  // leaving the map frees everything
  await p.evaluate(() => { __game.goMenu(); });
  const menu = await p.evaluate(() => document.getElementById('m-best').textContent);
  await p.evaluate(() => __game.loadTrack('eifel'));
  await p.waitForTimeout(300);
  const after = await mem();
  check(`${id}: leaving the map disposes all GPU resources`, after.geometries === base.geometries && after.textures === base.textures, `${JSON.stringify(base)} -> ${JSON.stringify(after)}`);
  await p.evaluate((id) => __game.loadTrack(id), id);
  await p.evaluate(() => { __game.goMenu(); });
  check(`${id}: menu says no record`, /sem recorde|no record/i.test(await p.evaluate(() => document.getElementById('m-best').textContent)) || /sem recorde|no record/i.test(menu), menu);
  await ctx.close();

  // phone portrait: HUD inside the viewport, no overlaps
  const m = await open({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await m.p.evaluate((id) => __game.loadTrack(id), id);
  await race(m.p, true);
  await steps(m.p, 3000);
  const lay = await m.p.evaluate(() => {
    const items = ['.hud-l', '.hud-r', '#h-speed', '[data-ctl=left]', '[data-ctl=right]', '[data-ctl=gas]', '[data-ctl=brake]'].map((s) => { const e = document.querySelector(s); return [s, e && e.offsetParent !== null ? e.getBoundingClientRect() : null]; }).filter(([, b]) => b && b.width);
    const out = [];
    for (const [s, b] of items) if (b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) out.push(`${s} outside`);
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const A = items[i][1], B = items[j][1]; if (A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom) out.push(`${items[i][0]} overlaps ${items[j][0]}`); }
    return { out, n: items.length };
  });
  check(`${id}: phone portrait HUD/touch layout ok`, lay.out.length === 0, lay.out.join('; ') || `${lay.n} elements`);
  await m.p.screenshot({ path: `shots/endless-${id}-portrait.png` });
  await m.ctx.close();
}
await browser.close();
console.log(results.join('\n'));
console.log(problems.length ? `\nCONSOLE PROBLEMS (${problems.length}):\n${[...new Set(problems)].join('\n')}` : '\nconsole: no errors or warnings');
if (problems.length) process.exitCode = 1;
