// Time of day: sky dome (gradient + sun/moon + stars), fog, light colors, car headlights, vaporwave ground grid
// (the vaporwave screen filter is CSS: body.vapor in style.css).
// Presets are fixed looks; 'real' follows the device clock, blending presets (re-evaluated every few seconds).
import * as THREE from 'three';

export const TODS = ['dawn', 'morning', 'afternoon', 'sunset', 'night', 'real', 'vapor'];

// el/az: light elevation/azimuth (deg). disk*: sun/moon disk in the sky (kept low so the chase cam sees it).
const P = {
  dawn: { top: 0x34457a, hor: 0xf2a68a, hemiS: 0x9a9cc8, hemiG: 0x3a3a44, hemiI: 1.4, sunC: 0xffb07a, sunI: 1.5, el: 10, az: 120,
    disk: 0xffd6a8, diskEl: 2.5, diskR: 2.2, glow: 0.7, stars: 0.35, fogN: 160, fogF: 620, lamps: 1 },
  morning: { top: 0x4a90e0, hor: 0xcfe3ee, hemiS: 0xeaf4ff, hemiG: 0x4a6a3a, hemiI: 2.1, sunC: 0xfff4e0, sunI: 2.3, el: 30, az: 90,
    disk: 0xfffbea, diskEl: 6, diskR: 1.5, glow: 0.35, stars: 0, fogN: 240, fogF: 760, lamps: 0 },
  // ≈ the original look (scene.js values)
  afternoon: { top: 0x6aa4d4, hor: 0x9fc4d8, hemiS: 0xdfefff, hemiG: 0x4a6a3a, hemiI: 2.2, sunC: 0xfff1d6, sunI: 2.2, el: 59.75, az: 59.04,
    disk: 0xfffbea, diskEl: 7, diskR: 1.4, glow: 0.3, stars: 0, fogN: 220, fogF: 700, lamps: 0 },
  sunset: { top: 0x2c3a7a, hor: 0xff8a4c, hemiS: 0xffb48c, hemiG: 0x45304a, hemiI: 1.6, sunC: 0xff8a48, sunI: 2.0, el: 7, az: 20,
    disk: 0xffc868, diskEl: 2, diskR: 2.6, glow: 0.9, stars: 0, fogN: 190, fogF: 650, lamps: 0 },
  night: { top: 0x03060f, hor: 0x18223c, hemiS: 0x6c86c8, hemiG: 0x1a2230, hemiI: 1.05, sunC: 0xa8bcff, sunI: 0.7, el: 40, az: -60,
    disk: 0xe8eeff, diskEl: 6, diskR: 1.3, glow: 0.25, stars: 1, fogN: 90, fogF: 480, lamps: 1 },
  vapor: { top: 0x14052e, hor: 0xff4fa6, hemiS: 0xff86e0, hemiG: 0x2a0c5c, hemiI: 1.7, sunC: 0x5ce8ff, sunI: 1.6, el: 25, az: -30,
    disk: 0xffffff, diskEl: 1.2, diskR: 7.5, glow: 0.6, stars: 0.6, fogN: 140, fogF: 620, lamps: 1, vapor: 1 },
};
// real time: [hour, preset]
const DAY = [[0, 'night'], [4.8, 'night'], [6.3, 'dawn'], [8.5, 'morning'], [13, 'afternoon'], [16.5, 'afternoon'], [18.3, 'sunset'], [19.6, 'night'], [24, 'night']];
const COLS = ['top', 'hor', 'hemiS', 'hemiG', 'sunC', 'disk'];
const NUMS = ['hemiI', 'sunI', 'el', 'az', 'diskEl', 'diskR', 'glow', 'stars', 'fogN', 'fogF', 'lamps'];
for (const k in P) for (const c of COLS) P[k][c] = new THREE.Color(P[k][c]);

const D2R = Math.PI / 180;
const setDir = (v, az, el) => v.set(Math.sin(az * D2R) * Math.cos(el * D2R), Math.sin(el * D2R), Math.cos(az * D2R) * Math.cos(el * D2R));

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FS = /* glsl */`
uniform vec3 top, hor, disk, sunDir;
uniform float diskR, glow, stars, vapor;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float e = d.y;
  vec3 c = mix(hor, top, smoothstep(0.0, 0.22, e));
  if (stars > 0.0) {
    float h = fract(sin(dot(floor(d * 150.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    c += step(0.9965, h) * stars * smoothstep(0.015, 0.08, e) * vec3(0.9, 0.92, 1.0);
  }
  float cs = dot(d, sunDir);
  c += disk * glow * pow(max(cs, 0.0), 40.0);
  float ang = acos(clamp(cs, -1.0, 1.0));
  if (ang < diskR) {
    if (vapor > 0.5) {
      float ly = (e - sunDir.y) / diskR; // -1 bottom .. 1 top
      float gap = clamp(0.42 - ly, 0.0, 1.4) * 0.45; // stripe gaps grow toward the bottom
      if (fract(ly * 5.0 + 0.5) >= gap) c = mix(vec3(1.0, 0.16, 0.62), vec3(1.0, 0.9, 0.3), clamp(ly * 0.5 + 0.55, 0.0, 1.0));
    } else c = disk;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

function makeGrid() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#ff3cd8'; g.fillRect(0, 0, 32, 2);
  g.fillStyle = '#38eaff'; g.fillRect(0, 0, 2, 32);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createTimeOfDay() {
  const S = { vapor: 0 };
  for (const c of COLS) S[c] = new THREE.Color();
  const U = {
    top: { value: S.top }, hor: { value: S.hor }, disk: { value: S.disk }, sunDir: { value: new THREE.Vector3(0, 0.1, 1) },
    diskR: { value: 0.03 }, glow: { value: 0 }, stars: { value: 0 }, vapor: { value: 0 },
  };
  // one set of objects for the whole session, moved into each new race scene (nothing to dispose per track)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12),
    new THREE.ShaderMaterial({ uniforms: U, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
  sky.renderOrder = -10; sky.frustumCulled = false;
  const spot = new THREE.SpotLight(0xfff0d0, 9, 80, 0.4, 0.6, 0);
  const v = new THREE.Vector3(), groundCol = new THREE.Color(), VAPOR_GROUND = new THREE.Color(0x1c0838), WHITE = new THREE.Color(1, 1, 1), VAPOR_TINT = new THREE.Color(0.9, 0.55, 1.25);
  const tinted = []; // vertex-colored world materials (track, scenery), tinted purple in vaporwave
  let fogK = 1, forced = null, over = null; // forced: a preset that overrides the user's choice on one map (endless Night City), over: per-map value overrides
  const sunDir = new THREE.Vector3(0, 1, 0);
  let scene = null, hemi = null, sun = null, ground = null, model = null, name = 'afternoon', lampsOn = false, realAcc = 0, gridTex = null;

  function mix(a, b, t) {
    for (const c of COLS) S[c].lerpColors(a[c], b[c], t);
    for (const k of NUMS) S[k] = a[k] + (b[k] - a[k]) * t;
    S.vapor = a.vapor || 0;
  }
  function realTime() {
    const now = new Date(), h = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    let i = 0;
    while (h > DAY[i + 1][0]) i++;
    const [h0, a] = DAY[i], [h1, b] = DAY[i + 1];
    mix(P[a], P[b], (h - h0) / (h1 - h0));
  }
  function apply() {
    if (forced) mix(P[forced], P[forced], 0); else if (name === 'real') realTime(); else mix(P[name], P[name], 0);
    if (over) for (const key in over) { if (COLS.includes(key)) S[key].set(over[key]); else S[key] = over[key]; }
    U.diskR.value = S.diskR * D2R; U.glow.value = S.glow; U.stars.value = S.stars; U.vapor.value = S.vapor;
    setDir(U.sunDir.value, S.az, S.diskEl);
    lampsOn = S.lamps > 0.5;
    document.body.classList.toggle('vapor', !!S.vapor);
    if (!scene) return;
    scene.background = S.hor;
    if (scene.fog) { scene.fog.color.copy(S.hor); if (scene.fog.near !== undefined) { scene.fog.near = S.fogN * fogK; scene.fog.far = S.fogF * fogK; } }
    if (hemi) { hemi.color.copy(S.hemiS); hemi.groundColor.copy(S.hemiG); hemi.intensity = S.hemiI; }
    setDir(sunDir, S.az, S.el);
    if (sun) { sun.color.copy(S.sunC); sun.intensity = S.sunI; sun.position.copy(sunDir); }
    spot.visible = lampsOn; // light count change recompiles materials, but only when switching day <-> night
    for (const m of tinted) m.color.copy(S.vapor ? VAPOR_TINT : WHITE);
    if (ground) { // vaporwave: dark ground with a glowing neon grid (emissive map, world-fixed so it scrolls by)
      const m = ground.material, map = S.vapor ? (gridTex ||= makeGrid()) : null, p = ground.geometry.parameters;
      if (m.emissiveMap !== map) { m.emissiveMap = map; m.needsUpdate = true; }
      m.color.copy(map ? VAPOR_GROUND : groundCol);
      m.emissive.setHex(map ? 0xffffff : 0);
      map?.repeat.set(p.width / 16, p.height / 16);
    }
    if (model) model.lamps.visible = lampsOn;
  }

  return {
    sunDir, // unit vector toward the sun (light), used by the Ultra shadow rig
    get sunLight() { return sun; },
    skyProxy: () => ({ geometry: sky.geometry, material: sky.material }), // for the Ultra environment map
    setFogScale(k) { fogK = k; apply(); }, // Ultra: slightly closer fog for depth
    set(n) { name = TODS.includes(n) ? n : 'afternoon'; realAcc = 0; apply(); return name; },
    // map-specific look: call BEFORE attach(); force(null) restores the user setting. preset = a TODS name (or null), values = { fogN, fogF, hor, ... }
    force(preset, values) { forced = TODS.includes(preset) ? preset : null; over = values || null; },
    // call right after buildWorld: takes over the scene's sky/fog/lights
    attach(s) {
      scene = s; hemi = sun = ground = null; tinted.length = 0;
      s.traverse((o) => {
        if (o.isHemisphereLight && !hemi) hemi = o;
        if (o.isDirectionalLight && !sun) sun = o;
        if (o.isMesh && o.material.vertexColors && !tinted.includes(o.material)) tinted.push(o.material);
        if (!ground && o.isMesh && o.geometry.type === 'PlaneGeometry' && o.material.isMeshLambertMaterial && !o.material.vertexColors) ground = o; // flat ground plane
      });
      if (ground) groundCol.copy(ground.material.color);
      s.add(sky, spot, spot.target);
      apply();
    },
    setCar(m) { model = m; m.lamps.visible = lampsOn; },
    update(dt, cam, car) {
      if (name === 'real' && (realAcc += dt) > 5) { realAcc = 0; apply(); }
      sky.position.copy(cam.position);
      if (S.vapor) { // vaporwave sun always sits on the horizon straight ahead
        cam.getWorldDirection(v);
        setDir(U.sunDir.value, Math.atan2(v.x, v.z) / D2R, S.diskEl);
      }
      if (lampsOn) {
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
        spot.position.set(car.x + fx * 1.5, 1.3, car.z + fz * 1.5);
        spot.target.position.set(car.x + fx * 26, 0, car.z + fz * 26);
      }
    },
  };
}
