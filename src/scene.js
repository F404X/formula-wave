// Builds the race world: ground, road, kerbs, gravel, barriers, start gantry; trackside dressing lives in scenery.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK, RENDER } from './config.js';
import { box } from './carModel.js';
import { buildScenery, sceneryOptions } from './scenery.js';

const C = (hex) => new THREE.Color(hex);
const COL = {
  gravelA: C('#d2bf8f'), gravelB: C('#c9b382'),
  roadA: C('#3a3c42'), roadB: C('#3e4046'), line: C('#e8e8e8'),
  kerbR: C('#d92b2b'), kerbW: C('#f2f2f2'), wallR: C('#c8302c'), wallW: C('#ededed'), wallTop: C('#8b8f96'),
};
const STRIDE = 2; // mesh segment = STRIDE samples

export function buildWorld(track, mobile) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(RENDER.SKY);
  scene.fog = new THREE.Fog(RENDER.SKY, RENDER.FOG_NEAR, RENDER.FOG_FAR);
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a6a3a, 2.2));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const disposables = [mat];

  // ground
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < track.n; i++) {
    minX = Math.min(minX, track.px[i]); maxX = Math.max(maxX, track.px[i]);
    minZ = Math.min(minZ, track.pz[i]); maxZ = Math.max(maxZ, track.pz[i]);
  }
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const groundGeo = new THREE.PlaneGeometry(maxX - minX + 1600, maxZ - minZ + 1600).rotateX(-Math.PI / 2).translate(cx, 0, cz);
  const opt = sceneryOptions(track.def);
  const groundMat = new THREE.MeshLambertMaterial({ color: opt.ground });
  // patchy fields + faint mowing stripes, computed per pixel from world position (no extra geometry)
  groundMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vGW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = 'varying vec2 vGW;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( diffuse, opacity );
      float gn = sin(vGW.x * 0.012) * sin(vGW.y * 0.014) + 0.6 * sin(vGW.x * 0.037 + 1.3) * sin(vGW.y * 0.029 + 0.7);
      diffuseColor.rgb *= 1.0 + 0.07 * floor(gn * 2.0 + 0.5) + 0.045 * step(0.5, fract((vGW.x + vGW.y) * 0.05));`);
  };
  scene.add(new THREE.Mesh(groundGeo, groundMat));
  disposables.push(groundGeo, groundMat);

  const trackGeo = buildTrackGeometry(track, opt);
  const gantry = buildGantry(track);
  const merged = mergeGeometries([trackGeo, gantry]);
  trackGeo.dispose(); gantry.dispose();
  scene.add(new THREE.Mesh(merged, mat));
  disposables.push(merged);

  const scenery = buildScenery(track, mobile, mat, { minX, maxX, minZ, maxZ }, opt);
  scene.add(...scenery.objects);
  disposables.push(scenery);

  return { scene, sun, dispose: () => disposables.forEach((d) => d.dispose()) };
}

function buildTrackGeometry(tr, opt) {
  const { n, px, pz } = tr;
  const pos = [], col = [], nor = [];
  const B = TRACK.BARRIER_DIST, HW = TRACK.HALF_WIDTH, KW = TRACK.KERB_WIDTH, H = TRACK.BARRIER_HEIGHT;
  // kerb flags: where curvature is high (dilated a bit)
  const kerb = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (Math.abs(tr.k[i]) > TRACK.KERB_CURVATURE) for (let j = -8; j <= 8; j++) kerb[(i + j + n) % n] = 1;
  // gravel traps on the outside of tight corners (+1 right / -1 left)
  const gravel = new Int8Array(n);
  for (let i = 0; i < n; i++) if (Math.abs(tr.k[i]) > 1 / 100) for (let j = -10; j <= 12; j++) gravel[(i + j + n) % n] = tr.k[i] > 0 ? 1 : -1;
  const runA = C(opt.grass), runB = runA.clone().multiplyScalar(0.9);

  const nrm = (i) => [-tr.tz[i], tr.tx[i]];
  const P = (i, off, y) => { const [nx, nz] = nrm(i); return [px[i] + nx * off, y, pz[i] + nz * off]; };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpN = new THREE.Vector3();
  function tri(a, b, c, color, want) {
    tmpA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    tmpB.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    tmpN.crossVectors(tmpA, tmpB);
    if (tmpN.x * want[0] + tmpN.y * want[1] + tmpN.z * want[2] < 0) { [b, c] = [c, b]; tmpN.negate(); }
    tmpN.normalize();
    for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); col.push(color.r, color.g, color.b); nor.push(tmpN.x, tmpN.y, tmpN.z); }
  }
  const quad = (a, b, c, d, color, want) => { tri(a, b, c, color, want); tri(a, c, d, color, want); };
  const UP = [0, 1, 0];
  const flat = (i, j, o0, o1, y, color) => quad(P(i, o0, y), P(i, o1, y), P(j, o1, y), P(j, o0, y), color, UP);

  for (let i = 0; i < n; i += STRIDE) {
    const j = (i + STRIDE) % n;
    const seg = i / STRIDE;
    const runoff = Math.floor(seg / 5) % 2 ? runA : runB;
    flat(i, j, -B, -HW, 0.03, runoff);
    flat(i, j, HW, B, 0.03, runoff);
    if (gravel[i]) { const s = gravel[i], gc = seg % 2 ? COL.gravelA : COL.gravelB; flat(i, j, s * (HW + KW + 1.6), s * (B - 0.15), 0.045, gc); }
    flat(i, j, -HW, HW, 0.06, Math.floor(seg / 3) % 2 ? COL.roadA : COL.roadB);
    flat(i, j, -HW + 0.25, -HW + 0.55, 0.09, COL.line);
    flat(i, j, HW - 0.55, HW - 0.25, 0.09, COL.line);
    if (kerb[i]) {
      const kc = seg % 2 ? COL.kerbR : COL.kerbW;
      flat(i, j, -HW - KW, -HW, 0.09, kc);
      flat(i, j, HW, HW + KW, 0.09, kc);
    }
    // barriers (both sides): inner face, top, outer face
    for (const s of [-1, 1]) {
      const [nx, nz] = nrm(i);
      const inward = [-nx * s, 0, -nz * s];
      const wc = Math.floor(seg / 1) % 2 ? COL.wallR : COL.wallW;
      const o = B * s, o2 = (B + 0.7) * s;
      quad(P(i, o, 0), P(j, o, 0), P(j, o, H), P(i, o, H), wc, inward);
      quad(P(i, o, H), P(j, o, H), P(j, o2, H), P(i, o2, H), COL.wallTop, UP);
      quad(P(i, o2, 0), P(j, o2, 0), P(j, o2, H), P(i, o2, H), COL.wallTop, [-inward[0], 0, -inward[2]]);
    }
  }
  // checkered start line across the road (2 rows x 10 columns)
  const cols = 10, w = (2 * HW) / cols;
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    const i0 = r, i1 = r + 1;
    flat(i0, i1, -HW + c * w, -HW + (c + 1) * w, 0.1, (r + c) % 2 ? COL.line : C('#202020'));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function buildGantry(tr) {
  const B = TRACK.BARRIER_DIST;
  const parts = [
    box(0.8, 7, 0.8, -B + 1, 3.5, 0, '#cfd3d8'), box(0.8, 7, 0.8, B - 1, 3.5, 0, '#cfd3d8'),
    box(2 * B, 1.4, 1, 0, 7.2, 0, '#1b1b1f'), box(6, 0.9, 1.05, 0, 7.2, 0, '#f2c014'),
  ];
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  // gantry is built along local x; orient across the track at sample 1
  const i = 1, yaw = Math.atan2(tr.tx[i], tr.tz[i]);
  g.rotateY(yaw);
  g.translate(tr.px[i], 0, tr.pz[i]);
  return g;
}
