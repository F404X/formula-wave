import './style.css';
import * as THREE from 'three';
import { PHYS, RENDER, TRACK, PARTICLES, CAMERA } from './config.js';
import { TRACKS } from './tracks.js';
import { buildTrack } from './track.js';
import { CARS, STAT_BARS, PALETTE } from './cars.js';
import { createCarState, placeOnTrack, stepCar } from './physics.js';
import { stepDrift } from './driftPhysics.js';
import { createDrift, createPopups, isNewBest, DRIFT_RULES } from './drift.js';
import { buildOpenCity, CITY_TOD } from './openCity.js';
import { createTimer, fmtTime, SPLIT_EVERY } from './timing.js';
import { buildWorld } from './scene.js';
import { buildDecor } from './trackDecor.js';
import { buildCarModel, buildCarModelUltra, setUltraEnv } from './carModel.js';
import { createPost } from './post.js';
import { createMenuUi, hydrateIcons, icon, buildCarStrip, carThumb, carThumbCss } from './ui.js';
import { MODES, tracksOf, trackOutline, DRIFT_SESSIONS, modeOfTrack, findMap } from './modes.js';
import { createChaseCamera } from './camera.js';
import { createParticles, TRAILS } from './particles.js';
import { createAudio } from './audio.js';
import { createDrivetrain } from './drivetrain.js';
import { createInput } from './input.js';
import { createGauges } from './gauges.js';
import { createMinimap } from './minimap.js';
import { buildEndlessMap, createEndlessTimer, endlessTod } from './endlessMaps.js';
import { createGarage } from './garage.js';
import { createTimeOfDay, TODS } from './timeOfDay.js';
import { settings, saveSettings, loadBest, saveBest, loadGhost, saveGhost, loadDriftBest, saveDriftBest } from './storage.js';
import { createDriftGuide } from './driftGuide.js';
import { t, tl, setLang, getLang, applyI18n } from './i18n.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const SEED = params.has('seed') ? +params.get('seed') >>> 0 : undefined; // endless maps: a fixed seed gives the same road every run
const TOUCH = params.has('touch') || matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const $ = (id) => document.getElementById(id);
document.body.classList.toggle('touch', TOUCH);
setLang(settings.lang);

// ---------- renderer ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
const ultra = () => settings.quality === 'ultra';
// internal resolution; with Ultra + antialiasing the image is smoothed instead of pixelated, so render a bit sharper
const qualityScale = () => Math.min(1, (RENDER.QUALITY[settings.quality] || RENDER.QUALITY.medium) * (ultra() && settings.aa ? RENDER.AA_BOOST : 1));
let baseScale = qualityScale();
let scale = baseScale;

const carMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const ghostMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.38, depthWrite: false });
const shadowGeo = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false });

const chase = createChaseCamera();
const tod = createTimeOfDay();
const post = createPost(renderer, { mobile: TOUCH, tod });
settings.tod = tod.set(settings.tod);
const garage = createGarage(carMat);
const audio = createAudio();
const drive = createDrivetrain();
const input = createInput({ onRestart: () => restart(), onPause: () => togglePause(), touchRoot: $('touch') });
const gauges = createGauges($('g-spd'), $('g-rpm'));
const minimap = createMinimap($('minimap'));

// ---------- game state ----------
const car = createCarState();
let trackDef, track, world, decor, particles, timer, carDef, carModel, ghostModel, shadow;
let mode = 'menu', prevMode = 'race', optionsReturn = 'menu';
let best = null, ghostData = null, lastLap = null;
const ghostRec = [];
let stepCount = 0, acc = 0, countdown = 0, pendingHit = 0, dustAcc = 0, smokeAcc = 0, toastUntil = 0, secResetAt = 0, menuT = 0;
const debug = { warp: 1, autopilot: null, onLap: null };
// game kind of the loaded map: 'race' (time attack), 'endless', 'drift' (drift.js scoring), 'open' (openCity.js free roam)
let kind = 'race', drift = null, driftBest = null;
const popups = createPopups($('dpops'));
const kindOf = (def) => (def.open ? 'open' : def.drift ? 'drift' : def.endless ? 'endless' : 'race');
const driftSession = () => DRIFT_SESSIONS.find((s) => s.id === settings.driftSession) || DRIFT_SESSIONS[1];

const carColors = (id) => settings.colors[id] || CARS.find((c) => c.id === id).colors;

function loadTrack(id) {
  trackDef = findMap(id) || TRACKS[0];
  settings.track = trackDef.id;
  kind = kindOf(trackDef);
  settings.modeTrack[modeOfTrack(trackDef.id)] = trackDef.id;
  if (world) { world.dispose(); decor.dispose(); particles.dispose(); }
  drift?.dispose(); drift = null;
  const endless = trackDef.endless ? buildEndlessMap(trackDef, { car, seed: SEED }) : null; // infinite road, streamed chunks (endless.js)
  const city = trackDef.open ? buildOpenCity(trackDef, { seed: SEED, mobile: TOUCH }) : null; // open world (openCity.js)
  const gen = endless || city;
  track = gen ? gen.track : buildTrack(trackDef);
  world = gen ? gen.world : buildWorld(track, TOUCH);
  decor = gen ? gen.decor : buildDecor(track, world.scene, TOUCH);
  const look = endless ? endlessTod(trackDef) : city ? CITY_TOD : trackDef.tod ? { force: trackDef.tod } : null;
  tod.force(look?.force, look?.over); // Night City is always night, Forest gets mist, drift tracks / city have a fixed dusk look; others follow the user's time of day
  document.body.classList.toggle('endless', !!endless);
  for (const k of ['race', 'endless', 'drift', 'open']) document.body.classList.toggle('mode-' + k, kind === k);
  tod.attach(world.scene);
  particles = createParticles(world.scene, TOUCH ? PARTICLES.MOBILE : PARTICLES.DESKTOP, PARTICLES.TRAIL_SCALE);
  timer = gen || kind === 'drift' ? createEndlessTimer() : createTimer(track);
  if (kind === 'drift') drift = createDrift(track, world.scene, driftSession());
  if (city) minimap.setOverview(city.overview);
  else if (!endless) minimap.setTrack(track);
  shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.scale.set(1.25, 1, 2.7);
  world.scene.add(shadow);
  if (carModel) { world.scene.add(carModel.group); world.scene.add(ghostModel.group); }
  placeOnTrack(car, track, TRACK.GRID_OFFSET);
  chase.snap(car);
  loadRecords();
}

function selectCar(id) {
  carDef = CARS.find((c) => c.id === id) || CARS[0];
  settings.car = carDef.id;
  const [c1, c2] = carColors(carDef.id);
  carModel?.dispose(); ghostModel?.dispose();
  carModel = ultra() ? buildCarModelUltra(carDef, c1, c2) : buildCarModel(carDef, c1, c2, carMat);
  tod.setCar(carModel);
  ghostModel = buildCarModel(carDef, c1, c2, ghostMat);
  ghostModel.group.visible = false;
  world.scene.add(carModel.group, ghostModel.group);
  garage.setCar(carDef, c1, c2, ultra());
  drive.setCar(carDef);
  gauges.setCar(carDef.stats.vmax * 3.6, drive.eng);
  audio.setEngine(carDef.engine);
  loadRecords();
}

function loadRecords() {
  if (!carDef || !track) return;
  if (kind !== 'race') { // no lap records on endless / drift / open maps (drift keeps its own best score)
    best = { time: null, sectors: null, splits: null, bestSectors: [null, null, null] }; ghostData = null;
    driftBest = kind === 'drift' ? loadDriftBest(trackDef.id, driftSession().id) : null;
    return;
  }
  best = loadBest(trackDef.id, carDef.id) || { time: null, sectors: null, splits: null, bestSectors: [null, null, null] };
  ghostData = loadGhost(trackDef.id, carDef.id);
}

// ---------- race flow ----------
function startRace() {
  hideScreens(); audio.pause(false); drive.reset();
  track.reset?.(SEED); // endless maps: a brand new road from the start
  placeOnTrack(car, track, TRACK.GRID_OFFSET);
  timer.reset(); particles.clear(); input.reset(); input.calibrate(); // current phone tilt = straight ahead
  ghostRec.length = 0; stepCount = 0; acc = 0; pendingHit = 0;
  countdown = 3.999; lastCd = 4;
  chase.snap(car);
  resetSectors(); $('h-flag').classList.add('hidden');
  if (drift) { drift.S.session = driftSession(); drift.reset(); popups.clear(); }
  setMode('countdown');
}
let lastCd = 4;
function tickCountdown(dt) {
  countdown -= dt;
  const n = Math.ceil(countdown);
  if (n !== lastCd) {
    lastCd = n;
    if (n > 0) { showCd(String(n)); audio.beep(false); }
    else { showCd(t('go')); audio.beep(true); timer.running = true; setMode('race'); setTimeout(() => mode === 'race' && hideCd(), 700); }
  }
}
const showCd = (s) => { $('countdown').textContent = s; $('countdown').classList.remove('hidden'); };
const hideCd = () => $('countdown').classList.add('hidden');

function restart() { if (['race', 'countdown', 'paused'].includes(mode)) startRace(); }
function togglePause() {
  if (mode === 'race' || mode === 'countdown') { prevMode = mode; setMode('paused'); audio.pause(true); show('pause'); }
  else if (mode === 'paused' && !$('pause').classList.contains('hidden')) resume();
}
function resume() { hideScreens(); audio.pause(false); setMode(prevMode); }

function simStep(inp) {
  if (kind === 'drift') stepDrift(car, carDef.stats, inp, track, PHYS.STEP); // drift handling profile on top of the car's stats
  else stepCar(car, carDef.stats, inp, track, PHYS.STEP);
  track.collide?.(car, carDef.stats, PHYS.STEP); // open city: buildings, props, city edge
  if (drift) drift.update(PHYS.STEP, car);
  timer.update(PHYS.STEP, car.prevIdx, car.idx, car.jumped);
  if (car.hit > pendingHit) pendingHit = car.hit;
  if (timer.running && stepCount++ % 4 === 0) ghostRec.push(+car.x.toFixed(2), +car.z.toFixed(2), +car.yaw.toFixed(3));
  if (timer.events.length) { for (const e of timer.events) onTimerEvent(e); timer.events.length = 0; }
}

function onTimerEvent(e) {
  if (e.type === 'invalid') { $('h-flag').textContent = t('invalid'); $('h-flag').classList.remove('hidden'); return; }
  if (e.type === 'sector') {
    const pb = best.bestSectors[e.sector];
    const good = pb == null || e.time <= pb;
    const el = $(`h-s${e.sector}`);
    el.textContent = e.time.toFixed(2);
    el.className = `sec ${good ? 'good' : 'bad'}`;
    if (good && timer.valid) { best.bestSectors[e.sector] = +e.time.toFixed(3); saveBest(trackDef.id, carDef.id, best); }
    return;
  }
  // lap
  lastLap = e.time;
  const isBest = e.valid && (best.time == null || e.time < best.time);
  if (isBest) {
    best.time = +e.time.toFixed(3);
    best.sectors = e.sectors.map((s) => +s.toFixed(3));
    best.splits = Array.from(e.splits, (s) => +s.toFixed(3));
    saveBest(trackDef.id, carDef.id, best);
    ghostData = ghostRec.slice();
    saveGhost(trackDef.id, carDef.id, ghostData);
  }
  toast(isBest ? t('newBest') : e.valid ? `${t('lapDone')} ${timer.lap - 1}` : t('invalid'), fmtTime(e.time), !e.valid);
  audio.chime(e.valid);
  ghostRec.length = 0; stepCount = 0;
  secResetAt = performance.now() + 3500;
  $('h-flag').classList.add('hidden');
  debug.onLap?.(e);
}

function resetSectors() { for (let i = 0; i < 3; i++) { const el = $(`h-s${i}`); el.textContent = `S${i + 1}`; el.className = 'sec'; } }
function toast(main, sub, bad) {
  const el = $('toast');
  el.innerHTML = `${main}<small>${sub}</small>`;
  el.className = bad ? 'bad' : '';
  toastUntil = performance.now() + 2600;
}

// ---------- per-frame visuals ----------
const hudCache = {};
const setText = (id, s) => { if (hudCache[id] !== s) { hudCache[id] = s; $(id).textContent = s; } };

function updateHud(now) {
  if (kind === 'drift') { updateDriftHud(); gauges.update(car.speed * 3.6, drive.rpm, car.vf < -0.5 ? 'R' : drive.gear, now); minimap.update(car); return; }
  if (track.endless || track.open) { // no lap/time/sectors: just the distance driven
    setText('h-time', `${(track.distance(car) / 1000).toFixed(2)} km`);
    if (track.open) minimap.update(car);
    gauges.update(car.speed * 3.6, drive.rpm, car.vf < -0.5 ? 'R' : drive.gear, now);
    return;
  }
  setText('h-lap', String(timer.lap));
  setText('h-time', fmtTime(timer.time));
  setText('h-best', fmtTime(best.time));
  setText('h-last', fmtTime(lastLap));
  minimap.update(car);
  gauges.update(car.speed * 3.6, drive.rpm, car.vf < -0.5 ? 'R' : drive.gear, now);
  let d = '';
  const pos = (car.idx + car.loc.t) / SPLIT_EVERY, si = Math.floor(pos);
  const s0 = best.splits?.[si], s1 = best.splits?.[si + 1];
  if (timer.running && timer.valid && s0 >= 0 && s1 >= 0 && timer.time > 1) {
    const dv = timer.time - (s0 + (s1 - s0) * (pos - si)); // best lap's time at this exact spot
    d = `${dv < 0 ? '-' : '+'}${Math.abs(dv).toFixed(2)}`;
  }
  if (hudCache.delta !== d) { hudCache.delta = d; const el = $('h-delta'); el.textContent = d; el.className = `delta ${d.startsWith('-') ? 'good' : 'bad'}`; }
  if (toastUntil && now > toastUntil) { toastUntil = 0; $('toast').classList.add('hidden'); } else if (toastUntil) $('toast').classList.remove('hidden');
  if (secResetAt && now > secResetAt) { secResetAt = 0; resetSectors(); }
}

// ---------- drift mode: HUD, score popups, results ----------
const fmtPts = (n) => Math.round(n).toLocaleString(getLang() === 'pt' ? 'pt-BR' : 'en-US');
const fmtClock = (s) => { if (s == null) return '--:--'; s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${r < 10 ? '0' : ''}${r}`; };
function updateDriftHud() {
  const S = drift.S, ses = S.session;
  setText('dh-total', fmtPts(S.total));
  let goal = ses.kind === 'time' ? `${t('drift_time')} ${fmtClock(S.timeLeft)}` : ses.kind === 'target' ? `${t('drift_target')} ${fmtPts(ses.value)} · ${fmtClock(S.time)}` : `${t('drift_free')} · ${fmtClock(S.time)}`;
  if (driftBest) goal += ` · ${t('drift_best')} ${ses.kind === 'target' ? fmtClock(driftBest.time) : fmtPts(driftBest.score)}`;
  setText('dh-goal', goal);
  setText('dh-live', S.cur ? '+' + fmtPts(S.live) : '');
  setText('dh-mult', S.cur || S.combo > 0 ? `x${S.mult.toFixed(2)}` : '');
  const link = S.cur ? 1 : Math.max(0, S.linkLeft / DRIFT_RULES.LINK);
  if (hudCache.link !== link) { hudCache.link = link; $('dh-link').style.transform = `scaleX(${link.toFixed(3)})`; }
}
function flushDriftEvents() {
  const S = drift.S;
  for (const e of S.events) {
    if (e.type === 'drift') {
      const tags = e.tags.map((k) => t('drift_tag_' + k)).join(' · ');
      popups.spawn(chase.cam, e.x, e.z, `<small>${t('drift_' + e.grade)}</small>+${fmtPts(e.score)}${tags ? `<em>${tags}</em>` : ''}`, e.grade);
      audio.chime?.(e.grade === 'perfect' || e.grade === 'great');
    } else if (e.type === 'fail') popups.spawn(chase.cam, e.x, e.z, t('drift_fail_' + e.reason), 'fail');
    else if (e.type === 'clip') popups.spawn(chase.cam, e.x, e.z, t('drift_clip'), 'clip');
  }
  S.events.length = 0;
  if (S.done && mode === 'race') showResults();
}
function showResults() {
  const S = drift.S, ses = S.session;
  if (!S.done) drift.end(car);
  flushPopupsOnly();
  const target = ses.kind === 'target';
  const nb = (target ? S.done && S.total >= ses.value : S.total > 0) && isNewBest(ses, driftBest, S);
  if (nb) { driftBest = { score: S.total, drift: S.bestDrift, time: target ? +S.doneTime.toFixed(2) : null, car: carDef.id }; saveDriftBest(trackDef.id, ses.id, driftBest); }
  $('r-track').textContent = `${tl(trackDef.name)} · ${tl(ses.label)}`;
  $('r-label').textContent = target ? t('drift_reached') : t('drift_score');
  $('r-score').textContent = target ? (S.total >= ses.value ? fmtClock(S.doneTime) : '--:--') : fmtPts(S.total);
  $('r-new').classList.toggle('hidden', !nb);
  const row = (k, v) => `<span>${t(k)}</span><b>${v}</b>`;
  $('r-stats').innerHTML = [target ? row('drift_score', fmtPts(S.total)) : '', row('drift_count', S.drifts), row('drift_bestDrift', fmtPts(S.bestDrift)),
    row('drift_maxCombo', `x${(1 + Math.min(DRIFT_RULES.COMBO_MAX, S.maxCombo) * DRIFT_RULES.COMBO_STEP).toFixed(2)}`),
    row('drift_best', driftBest ? (target ? fmtClock(driftBest.time) : fmtPts(driftBest.score)) : t('drift_noBest'))].join('');
  audio.pause(false);
  setMode('results'); show('results'); applyI18n($('results'));
  $('r-label').textContent = target ? t('drift_reached') : t('drift_score');
}
const flushPopupsOnly = () => { if (drift) drift.S.events.length = 0; };
// drift: the camera looks between the nose and the direction of travel, so a big slide stays readable
const camCar = { x: 0, z: 0, yaw: 0, vf: 0 };
function camTarget() {
  if (kind !== 'drift') return car;
  camCar.x = car.x; camCar.z = car.z; camCar.vf = car.speed; camCar.yaw = car.yaw + (car.beta || 0) * 0.6;
  return camCar;
}

function syncCar() {
  carModel.group.position.set(car.x, 0, car.z);
  carModel.group.rotation.y = car.yaw;
  const wa = -car.steer * 0.4;
  carModel.wheels[0].rotation.y = carModel.wheels[1].rotation.y = wa;
  shadow.position.set(car.x, 0.13, car.z);
  shadow.visible = !post.ultra; // Ultra has real shadows
  shadow.rotation.y = car.yaw;
}

function updateGhost() {
  const g = ghostModel.group;
  g.visible = false;
  if (!settings.ghost || !ghostData || mode === 'menu' || !timer.running) return;
  const f = timer.time * 30, i = Math.floor(f), o = i * 3;
  if (o + 5 >= ghostData.length) return;
  const a = f - i;
  g.position.set(ghostData[o] + (ghostData[o + 3] - ghostData[o]) * a, 0, ghostData[o + 1] + (ghostData[o + 4] - ghostData[o + 1]) * a);
  let dy = ghostData[o + 5] - ghostData[o + 2];
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  g.rotation.y = ghostData[o + 2] + dy * a;
  g.visible = true;
}

function effects(dt, inp) {
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), rx = -fz, rz = fx;
  const bx = car.x - fx * 1.5, bz = car.z - fz * 1.5;
  if ((car.onGrass || track.dirt) && car.speed > 4) { // dirt roads kick up (less) dust too
    dustAcc += dt * (8 + car.speed * 0.8) * (car.onGrass ? 1 : 0.4);
    for (; dustAcc >= 1; dustAcc--) { const s = Math.random() < 0.5 ? 1 : -1; particles.dust(bx + rx * 0.86 * s, bz + rz * 0.86 * s, car.speed); }
  }
  let smoke = Math.max(0, car.slip - 3) * 2;
  if (inp.handbrake && car.speed > 5) smoke += 6;
  if (car.braking && inp.brake > 0.9 && car.speed > 55) smoke += 1;
  if (mode === 'race' && smoke > 0 && !car.onGrass) {
    smokeAcc += dt * smoke * 5;
    for (; smokeAcc >= 1; smokeAcc--) { const s = Math.random() < 0.5 ? 1 : -1; particles.smoke(bx + rx * 0.86 * s, bz + rz * 0.86 * s); }
  }
  if (pendingHit > 2) {
    particles.sparks(car.x + car.loc.nx * Math.sign(car.d), car.z + car.loc.nz * Math.sign(car.d));
    audio.thump(pendingHit);
  }
  pendingHit = 0;
  particles.trail(settings.trail, dt, car.x - fx * 2.5, 0.55, car.z - fz * 2.5, car.yaw, mode === 'race' ? car.speed : 0);
}

// ---------- adaptive resolution ----------
let fpsFrames = 0, fpsTime = 0, goodSecs = 0, fps = 60;
function perf(dt) {
  fpsFrames++; fpsTime += dt;
  if (fpsTime < 1) return;
  fps = fpsFrames / fpsTime; fpsFrames = 0; fpsTime = 0;
  if (document.hidden || mode === 'paused' || params.has('fixedres')) return; // ?fixedres: no adaptive resolution (screenshots)
  if (fps < RENDER.FPS_DROP && scale > RENDER.MIN_SCALE) { scale = Math.max(RENDER.MIN_SCALE, scale * 0.85); goodSecs = 0; resize(); }
  else if (fps > RENDER.FPS_RAISE && scale < baseScale) { if (++goodSecs >= 4) { scale = Math.min(baseScale, scale / 0.85); goodSecs = 0; resize(); } }
  else goodSecs = 0;
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const rw = Math.max(1, Math.floor(w * scale)), rh = Math.max(1, Math.floor(h * scale));
  renderer.setSize(rw, rh, false);
  post.resize(rw, rh);
  chase.cam.aspect = w / h;
  chase.cam.updateProjectionMatrix();
  garage.resize(w, h);
  minimap.resize();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
window.visualViewport?.addEventListener('resize', resize);

// ---------- main loop ----------
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastT) / 1000, RENDER.MAX_DT);
  lastT = now;
  perf(dt);
  if (mode === 'garage') { garage.update(dt); post.render(garage.scene, garage.cam, null, dt); return; }
  const inp = input.update();
  if (mode === 'race') {
    acc += dt * debug.warp;
    while (acc >= PHYS.STEP) { acc -= PHYS.STEP; debug.autopilot?.(car, inp); simStep(inp); }
  } else if (mode === 'countdown') tickCountdown(dt);
  if (drift) flushDriftEvents();
  syncCar();
  carModel.spin?.(car.vf * dt);
  if (mode !== 'paused') { effects(dt, inp); particles.update(dt); decor.update(dt, chase.cam); }
  if (mode === 'menu') { menuT += dt; chase.orbit(car.x, car.z, menuT); }
  else if (mode !== 'paused') chase.update(camTarget(), carDef.stats.vmax, dt);
  updateGhost();
  if (mode !== 'menu') updateHud(now);
  const live = mode === 'race' || mode === 'countdown';
  if (mode !== 'paused') drive.update(car.vf, live ? Math.max(inp.throttle, car.vf < -0.5 ? inp.brake : 0) : 0, dt, mode === 'race', car.onGrass);
  audio.update(drive, live, car.slip, car.onGrass, car.speed);
  tod.update(dt, chase.cam, car);
  post.render(world.scene, chase.cam, car, dt);
}

// ---------- menu selector (ui.js) ----------
// Basic adapter over the existing track list; the mode/drift/open logic extends or replaces it.
const menuApi = {
  modes: MODES, tracksOf, trackOutline, DRIFT_SESSIONS,
  get mode() { return settings.mode || modeOfTrack(trackDef.id); },
  get track() { return trackDef.id; },
  get driftSession() { return settings.driftSession || 't120'; },
  selectMode(id) {
    settings.mode = id;
    const list = tracksOf(id);
    if (list.length && !list.some((d) => d.id === trackDef.id)) loadTrack((list.find((d) => d.id === settings.modeTrack[id]) || list[0]).id); // last track used in that mode
    saveSettings(); refreshMenu();
  },
  selectTrack(id) { if (findMap(id)) { loadTrack(id); settings.mode = modeOfTrack(id); } saveSettings(); refreshMenu(); },
  selectDriftSession(id) { settings.driftSession = id; if (drift) drift.S.session = driftSession(); loadRecords(); saveSettings(); refreshMenu(); },
};
const menuUi = createMenuUi(menuApi);

// ---------- screens ----------
const SCREENS = ['menu', 'options', 'pause', 'garage', 'results', 'guide'];
const driftGuide = createDriftGuide({ el: $('guide') });
function hideScreens() { SCREENS.forEach((s) => $(s).classList.add('hidden')); }
function show(name) { hideScreens(); $(name).classList.remove('hidden'); }
function applyTouchUi() {
  const b = document.body.classList;
  $('touch').classList.toggle('gyro', settings.gyro);
  b.toggle('joy', settings.steerCtl === 'stick');
  for (const s of ['s', 'm', 'l']) b.toggle('ts-' + s, settings.touchSize === s);
  for (const th of ['classic', 'neon', 'solid', 'ghost']) b.toggle('tt-' + th, settings.touchTheme === th);
}
function setMode(m) {
  mode = m;
  document.body.classList.toggle('in-garage', m === 'garage'); // vaporwave filter stays off in the garage
  const racing = m === 'race' || m === 'countdown' || m === 'paused';
  $('hud').classList.toggle('hidden', !racing);
  $('touch').classList.toggle('hidden', !(racing && TOUCH));
  applyTouchUi();
  if (racing) minimap.resize(); // the canvas has no size while the HUD is hidden
  if (!racing) { hideCd(); $('toast').classList.add('hidden'); toastUntil = 0; }
}

function goMenu() {
  audio.pause(false);
  track.reset?.(SEED);
  placeOnTrack(car, track, TRACK.GRID_OFFSET); particles.clear(); timer.reset();
  setMode('menu'); show('menu'); refreshMenu();
}
function goGarage() { setMode('garage'); show('garage'); garage.setTrail(settings.trail); refreshGarage(); }
function goOptions(from) { optionsReturn = from; show('options'); refreshOptions(); }

function refreshMenu() {
  applyI18n();
  { const m = MODES.find((x) => x.id === (settings.mode || modeOfTrack(trackDef.id))); $('m-sub').textContent = m ? tl(m.desc) : t('subtitle'); }
  menuUi.refresh(); // mode icons + track cards with thumbnails (ui.js)
  $('m-carimg').style.backgroundImage = carThumbCss(carThumb(carDef, ...carColors(carDef.id)), ...carColors(carDef.id));
  $('m-car').textContent = `${carDef.name} — ${tl(carDef.role)}`;
  $('m-best').textContent = kind === 'endless' ? t('noRecordEndless') : kind === 'open' ? t('open_free')
    : kind === 'drift' ? (driftBest ? `${t('drift_best')} ${driftSession().kind === 'target' ? fmtClock(driftBest.time) : fmtPts(driftBest.score)}` : t('drift_noBest'))
    : best.time != null ? `${t('bestTime')} ${fmtTime(best.time)}` : t('noTime');
  $('m-hint').textContent = TOUCH ? t('hintTouch') : t('hintKeys');
}

const TILT_RANGE = { high: 16, medium: 24, low: 34 }; // degrees of roll for full lock
function refreshOptions() {
  applyI18n();
  const seg = (id, v) => $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  seg('o-lang', settings.lang); seg('o-quality', settings.quality); seg('o-steer', settings.steerCtl); seg('o-gyrosens', settings.gyroSens); seg('o-tsize', settings.touchSize); seg('o-ttheme', settings.touchTheme); applyTouchUi(); input.setTiltRange(TILT_RANGE[settings.gyroSens] || 24);
  const tog = (id, on) => { const b = $(id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); const sm = b.querySelector('small'); if (sm) sm.textContent = t(on ? 'on' : 'off'); else b.textContent = t(on ? 'on' : 'off'); };
  tog('o-ghost', settings.ghost); tog('o-sound', !settings.muted); tog('o-gyro', settings.gyro);
  tog('o-gyroinv', settings.gyroInvert); tog('o-fs', !!document.fullscreenElement);
  seg('o-tod', settings.tod);
  tog('o-aa', ultra() && settings.aa); $('o-aa').disabled = !ultra(); $('o-aarow').classList.toggle('disabled', !ultra());
  $('o-aarow').title = ultra() ? '' : t('aaHint'); $('o-aa').querySelector('small').textContent = ultra() ? t(settings.aa ? 'on' : 'off') : t('aaHint');
  $('b-mute').classList.toggle('off', settings.muted);
}

function refreshGarage() {
  applyI18n();
  $('g-name').textContent = carDef.name;
  $('g-role').textContent = `${t('cls_' + carDef.cls)} · ${tl(carDef.role)}`;
  $('g-stats').innerHTML = STAT_BARS.map(([k, lo, hi, label]) =>
    `<div class="stat"><span>${t(label)}</span><div class="bar"><i style="width:${Math.round(8 + 92 * Math.min(1, Math.max(0, (carDef.stats[k] - lo) / (hi - lo))))}%"></i></div></div>`).join('');
  const [c1, c2] = carColors(carDef.id);
  const sw = (id, cur) => { $(id).innerHTML = PALETTE.map((c) => `<button data-c="${c}" class="${c === cur ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join(''); };
  sw('g-c1', c1); sw('g-c2', c2);
  $('g-trails').innerHTML = TRAILS.map((id) => `<button data-t="${id}" class="${id === settings.trail ? 'on' : ''}" title="${t('trail_' + id)}" aria-label="${t('trail_' + id)}">${icon('trail_' + id)}<small>${t('trail_' + id)}</small></button>`).join('');
  buildCarStrip($('g-cars'), CARS, carDef.id, carColors);
}

function cycleCar(dir) {
  const i = CARS.indexOf(carDef);
  selectCar(CARS[(i + dir + CARS.length) % CARS.length].id);
  saveSettings(); refreshGarage();
}
function setColor(slot, c) {
  const cols = carColors(carDef.id).slice();
  cols[slot] = c;
  settings.colors[carDef.id] = cols; saveSettings();
  garage.setColors(cols[0], cols[1]); carModel.setColors(cols[0], cols[1]); ghostModel.setColors(cols[0], cols[1]);
  refreshGarage();
}

async function setFullscreen(on) {
  try {
    if (on) {
      const el = document.documentElement;
      await (el.requestFullscreen?.() || el.webkitRequestFullscreen?.());
      if (TOUCH) await screen.orientation?.lock?.('landscape').catch(() => {});
    } else if (document.fullscreenElement) await document.exitFullscreen();
  } catch { /* not supported (iPhone Safari): ignore */ }
  setTimeout(refreshOptions, 150);
}

function setMuted(m) { settings.muted = m; saveSettings(); audio.setMuted(m); refreshOptions(); }

// ---------- bindings (registered once) ----------
const on = (id, fn) => $(id).addEventListener('click', fn);
on('m-play', () => {
  if (kind === 'drift' && !settings.driftGuideSeen) { settings.driftGuideSeen = true; saveSettings(); driftGuide.open(startRace); } // first drift session: show the guide, then start
  else startRace();
});
on('m-guide', () => driftGuide.open());
on('p-guide', () => driftGuide.open());
on('m-garage', () => { garageFrom = null; goGarage(); });
on('m-options', () => goOptions('menu'));
on('m-carcard', () => { garageFrom = null; goGarage(); });
on('o-back', () => (optionsReturn === 'pause' ? show('pause') : (show('menu'), refreshMenu())));
on('p-resume', resume);
on('p-restart', startRace);
on('p-options', () => goOptions('pause'));
// Garage opened from pause: colors/trail apply to the running lap. Only changing the car (other physics,
// other records) ends it, so back/play return to the paused race when the car is the same.
let garageFrom = null, carAtGarage = null;
const sameCarFromPause = () => garageFrom === 'pause' && carDef.id === carAtGarage;
const backToPause = () => { garageFrom = null; setMode('paused'); show('pause'); audio.pause(true); };
on('p-garage', () => { garageFrom = 'pause'; carAtGarage = carDef.id; audio.pause(false); goGarage(); });
on('p-menu', goMenu);
on('p-enddrift', () => { if (drift) { hideScreens(); showResults(); } });
on('r-retry', startRace);
on('r-menu', goMenu);
on('g-prev', () => cycleCar(-1));
on('g-next', () => cycleCar(1));
on('g-back', () => (sameCarFromPause() ? backToPause() : goMenu()));
on('g-play', () => { if (sameCarFromPause()) { backToPause(); resume(); } else startRace(); });
on('b-pause', togglePause);
on('b-mute', () => setMuted(!settings.muted));
on('o-ghost', () => { settings.ghost = !settings.ghost; saveSettings(); refreshOptions(); });
on('o-sound', () => setMuted(!settings.muted));
on('o-fs', () => setFullscreen(!document.fullscreenElement));
$('o-tod').addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.tod = tod.set(v); post.refreshEnv(); saveSettings(); refreshOptions(); } });
on('o-aa', () => { if (!ultra()) return; settings.aa = !settings.aa; saveSettings(); applyQuality(); refreshOptions(); });
$('g-cars').addEventListener('click', (e) => { const id = e.target.closest('[data-car]')?.dataset.car; if (id && id !== carDef.id) { selectCar(id); saveSettings(); refreshGarage(); } });
on('o-gyroinv', async () => { settings.gyroInvert = !settings.gyroInvert; saveSettings(); await input.enableGyro(settings.gyro, settings.gyroInvert); refreshOptions(); });
on('o-gyro', async () => {
  const want = !settings.gyro;
  const res = await input.enableGyro(want, settings.gyroInvert);
  $('o-msg').textContent = res === 'ok' ? '' : t('gyro_' + res);
  settings.gyro = res === 'ok' ? want : false; saveSettings(); refreshOptions();
});
$('o-gyrosens').addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.gyroSens = v; saveSettings(); refreshOptions(); } });
on('o-gyrocal', () => { input.calibrate(); $('o-msg').textContent = t('gyroCalDone'); });
$('o-tsize').addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.touchSize = v; saveSettings(); refreshOptions(); } });
$('o-ttheme').addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.touchTheme = v; saveSettings(); refreshOptions(); } });
$('o-steer').addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.steerCtl = v; saveSettings(); refreshOptions(); } });
$('o-lang').addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.lang = v; setLang(v); saveSettings(); refreshOptions(); } });
$('o-quality').addEventListener('click', (e) => {
  const v = e.target.closest('[data-v]')?.dataset.v;
  if (!v) return;
  const was = settings.quality;
  settings.quality = v; saveSettings();
  applyQuality(was !== v && (was === 'ultra' || v === 'ultra')); refreshOptions();
});
// quality / antialiasing changed: resolution, render pipeline and (Ultra <-> others) the car models
function applyQuality(rebuildCars = true) {
  baseScale = scale = qualityScale();
  post.configure({ ultra: ultra(), aa: settings.aa });
  if (rebuildCars && carDef) { selectCar(carDef.id); if (mode === 'garage') refreshGarage(); }
  resize();
}
$('g-c1').addEventListener('click', (e) => e.target.dataset.c && setColor(0, e.target.dataset.c));
$('g-c2').addEventListener('click', (e) => e.target.dataset.c && setColor(1, e.target.dataset.c));
$('g-trails').addEventListener('click', (e) => {
  const id = e.target.closest('[data-t]')?.dataset.t;
  if (!id) return;
  settings.trail = id; saveSettings(); garage.setTrail(id); refreshGarage();
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && mode === 'garage') $('g-back').click();
  else if (e.code === 'Escape' && !$('options').classList.contains('hidden')) $('o-back').click();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && (mode === 'race' || mode === 'countdown')) togglePause(); });
document.addEventListener('fullscreenchange', refreshOptions);

// block browser gestures (zoom, pull-to-refresh, long-press menu) outside scrollable panels
const blockOutsidePanels = (e) => { if (!e.target.closest?.('.screen, .gpanel')) e.preventDefault(); };
document.addEventListener('touchmove', blockOutsidePanels, { passive: false });
document.addEventListener('touchstart', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
['gesturestart', 'gesturechange', 'contextmenu', 'dblclick', 'selectstart'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault()));

// audio (and saved tilt steering) can only start after a user gesture
function firstGesture() {
  audio.init(); audio.setMuted(settings.muted);
  if (settings.gyro) input.enableGyro(true, settings.gyroInvert).then((r) => { if (r !== 'ok') { settings.gyro = false; saveSettings(); refreshOptions(); } });
  window.removeEventListener('pointerdown', firstGesture);
  window.removeEventListener('keydown', firstGesture);
}
window.addEventListener('pointerdown', firstGesture);
window.addEventListener('keydown', firstGesture);

// ---------- boot ----------
if (!findMap(settings.track)) settings.track = TRACKS[0].id;
if (!settings.mode || !tracksOf(settings.mode).some((d) => d.id === settings.track)) settings.mode = modeOfTrack(settings.track);
settings.modeTrack ||= {};
if (!TRAILS.includes(settings.trail)) settings.trail = 'none';
hydrateIcons();
post.configure({ ultra: ultra(), aa: settings.aa });
loadTrack(settings.track);
selectCar(settings.car);
resize();
setMode('menu'); show('menu'); refreshMenu(); refreshOptions();
requestAnimationFrame(frame);

if (DEBUG) {
  import('./debug.js').then((m) => m.attach({
    THREE, renderer, input, debug, car, settings, CARS, TRACKS, CAMERA, drive,
    get track() { return track; }, get timer() { return timer; }, get carDef() { return carDef; },
    get mode() { return mode; }, get best() { return best; }, get fps() { return fps; }, get scale() { return scale; },
    get particles() { return particles; }, get drift() { return drift; }, get kind() { return kind; }, popups, get ghostData() { return ghostData; }, get ghostVisible() { return ghostModel.group.visible; },
    startRace, selectCar, goMenu, goGarage, togglePause, restart, resize, loadTrack,
    skipCountdown() { countdown = 0.001; },
    setTod(v) { settings.tod = tod.set(v); },
    render: () => renderer.info.render,
  }));
}
