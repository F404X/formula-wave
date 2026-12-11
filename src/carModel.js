// Low-poly cars (F1 and road sports cars) built from primitives, merged into one vertex-colored mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const DARK = '#1a1a1e', TIRE = '#111114', HELMET = '#f4f4f4';
const tmpColor = new THREE.Color();

export function part(geo, x, y, z, color, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  tmpColor.set(color);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpColor.r; c[i * 3 + 1] = tmpColor.g; c[i * 3 + 2] = tmpColor.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export const box = (w, h, l, x, y, z, color, ry) => part(new THREE.BoxGeometry(w, h, l), x, y, z, color, ry);
const wheel = (r, w, x, y, z) => part(new THREE.CylinderGeometry(r, r, w, 8), x, y, z, TIRE, 0, Math.PI / 2);

export function bodyGeometry(def, primary, secondary) {
  if (def.look.type === 'road') return roadGeometry(def.look, primary, secondary);
  const L = def.look;
  const parts = [
    box(1.3, 0.1, 4.3, 0, 0.16, -0.1, DARK),                         // floor
    box(0.82, 0.46, 2.6, 0, 0.42, 0.1, primary),                     // tub
    box(0.5, 0.3, 1.4 * L.nose, 0, 0.36, 1.35 + 0.7 * L.nose, primary), // nose
    box(0.3, 0.2, 0.3, 0, 0.3, 2.05 + 1.4 * L.nose - 0.7, secondary),
    box(1.9 * L.wing, 0.08, 0.5, 0, 0.16, 2.25 + 0.5 * (L.nose - 1), secondary), // front wing
    box(0.06, 0.26, 0.56, 0.95 * L.wing, 0.24, 2.25 + 0.5 * (L.nose - 1), DARK),
    box(0.06, 0.26, 0.56, -0.95 * L.wing, 0.24, 2.25 + 0.5 * (L.nose - 1), DARK),
    box(0.46 * L.pod, 0.42, 1.5, 0.58 + 0.12 * L.pod, 0.4, -0.25, primary),  // sidepods
    box(0.46 * L.pod, 0.42, 1.5, -0.58 - 0.12 * L.pod, 0.4, -0.25, primary),
    box(0.62, 0.5, 1.5, 0, 0.62, -0.95, primary),                    // engine cover
    box(0.3, 0.34, 0.5, 0, 0.98, -0.3, secondary),                   // airbox
    box(0.3, 0.26, 0.32, 0, 0.82, 0.28, HELMET),                     // helmet
    box(0.56, 0.07, 0.07, 0, 0.98, 0.58, DARK),                      // halo
    box(0.07, 0.3, 0.07, 0, 0.82, 0.6, DARK),
    box(1.45, 0.08, 0.45, 0, 0.78 + 0.32 * L.rear, -2.2, secondary), // rear wing
    box(1.45, 0.06, 0.3, 0, 0.6 + 0.2 * L.rear, -2.25, DARK),
    box(0.06, 0.5 + 0.2 * L.rear, 0.55, 0.74, 0.6 + 0.16 * L.rear, -2.2, secondary),
    box(0.06, 0.5 + 0.2 * L.rear, 0.55, -0.74, 0.6 + 0.16 * L.rear, -2.2, secondary),
    box(0.12, 0.5, 0.12, 0, 0.55, -2.05, DARK),
    wheel(0.4, 0.48, 0.86, 0.4, -1.5), wheel(0.4, 0.48, -0.86, 0.4, -1.5), // rear wheels
    box(1.7, 0.07, 0.07, 0, 0.36, 1.5, DARK),                        // front suspension
    box(1.6, 0.07, 0.07, 0, 0.4, -1.5, DARK),
  ];
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// Convex block from 8 corner points (0-3 bottom, 4-7 top, same winding), flat-shaded, faces pointing outwards.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
const FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
function hull(v, x, y, z, color) {
  const c = v.reduce((s, p) => [s[0] + p[0] / 8, s[1] + p[1] / 8, s[2] + p[2] / 8], [0, 0, 0]), pos = [];
  for (const f of FACES) {
    let q = f.map((i) => v[i]);
    _a.fromArray(q[1]).sub(_b.fromArray(q[0])); _n.fromArray(q[2]).sub(_b);
    _n.crossVectors(_a, _n);
    const m = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
    if (_n.x * (m[0] - c[0]) + _n.y * (m[1] - c[1]) + _n.z * (m[2] - c[2]) < 0) q = q.reverse();
    pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return part(g, x, y, z, color);
}
// Truncated box: bottom w0 x l0 at y, top w1 x l1 at y+h, top shifted by zTop.
export function frustum(w0, l0, w1, l1, h, x, y, z, color, zTop = 0) {
  return hull([[-w0 / 2, 0, -l0 / 2], [w0 / 2, 0, -l0 / 2], [w0 / 2, 0, l0 / 2], [-w0 / 2, 0, l0 / 2],
    [-w1 / 2, h, zTop - l1 / 2], [w1 / 2, h, zTop - l1 / 2], [w1 / 2, h, zTop + l1 / 2], [-w1 / 2, h, zTop + l1 / 2]], x, y, z, color);
}
// Wedge: width w from z0 to z1 at height y, top 0.97 as wide, rising to hB at the back edge and hF at the front edge.
function slab(w, z0, z1, hB, hF, y, color) {
  const t = w * 0.485;
  return hull([[-w / 2, 0, z0], [w / 2, 0, z0], [w / 2, 0, z1], [-w / 2, 0, z1], [-t, hB, z0], [t, hB, z0], [t, hF, z1], [-t, hF, z1]], 0, y, 0, color);
}

const GLASS = '#1c2633', LIGHT = '#fff3c4', TAIL = '#d3141c', GRILLE = '#141418', CHROME = '#c9ced6', Y0 = 0.2;
// lamp boxes: classic bodies keep them inside the nose/tail, slab bodies (look.nose set) have flat vertical faces
function lampPos(k) {
  const top = Y0 + k.h, w = k.fender ? k.W * 0.84 : k.W;
  if (k.nose === undefined) return { hx: w / 2 - 0.3, hy: top - 0.12, hz: k.L * 0.47, tx: w / 2 - 0.28, ty: top - 0.12, tz: -k.L * 0.475 };
  return { hx: w / 2 - 0.3, hy: Math.max(Y0 + 0.1, Y0 + k.h * k.nose - 0.12), hz: k.L / 2 - 0.03, tx: w / 2 - 0.28, ty: top - 0.12, tz: -k.L / 2 + 0.03 };
}

// Road sports car. look: L length, W width, h body height, cab cabin length, cz cabin center z,
// roof roof height, rake roof shift back, wheels {x, zf, zr, r, w}, roadster, wing, stripe.
// Optional shapes: nose (< 1 slopes the hood down to that fraction of h, sets slab body), roofLen (roof / cab length, default .52),
// fender (narrow waist + fender plates over the wheels), screen/seat (roadster windscreen / seat height), hoop, sidepipe,
// roofWing, vents, scoop, chrome, duck, haunch, doors4, lip, intake, deck, fin, splitter.
function roadGeometry(k, primary, secondary) {
  const { L, W, h } = k, top = Y0 + h, wh = k.wheels, y0 = Y0, slabBody = k.nose !== undefined, hf = k.nose ?? 1;
  const bw = k.fender ? W * 0.84 : W, zw = k.cz + k.cab / 2, lp = lampPos(k), topF = y0 + h * hf;
  const hoodY = (z) => top - (top - topF) * Math.max(0, (z - zw) / (L / 2 - zw)); // hood surface height at z
  const parts = [];
  if (slabBody) parts.push(slab(bw, -L / 2, zw, h, h, y0, primary), slab(bw, zw, L / 2, h, h * hf, y0, primary));
  else parts.push(frustum(W, L, W * 0.97, L * 0.95, h, 0, y0, 0, primary),
    frustum(W * 0.97, L * 0.36, W * 0.9, L * 0.3, 0.08, 0, top, L * 0.29, primary, -0.04));          // body + hood bulge
  parts.push(
    box(bw * 0.9, 0.14, 0.08, 0, y0 + 0.16, L / 2 - 0.02, GRILLE),                              // grille
    box(0.34, 0.1, 0.06, lp.hx, lp.hy, lp.hz, LIGHT), box(0.34, 0.1, 0.06, -lp.hx, lp.hy, lp.hz, LIGHT),
    box(0.4, 0.1, 0.06, lp.tx, lp.ty, lp.tz, TAIL), box(0.4, 0.1, 0.06, -lp.tx, lp.ty, lp.tz, TAIL),
    box(bw * 1.01, 0.08, L * 0.6, 0, y0 + 0.08, 0, secondary),                                  // side skirts / accent
    box(0.12, 0.08, 0.1, 0.35, y0 + 0.06, -L / 2 + 0.02, GRILLE), box(0.12, 0.08, 0.1, -0.35, y0 + 0.06, -L / 2 + 0.02, GRILLE)); // exhaust
  if (k.roadster) {
    parts.push(frustum(bw * 0.86, 0.12, bw * 0.8, 0.06, k.screen ?? 0.3, 0, top, zw, GLASS, -0.18)); // windshield
    parts.push(box(bw * 0.8, 0.05, k.cab * 0.7, 0, top + 0.01, k.cz - 0.1, '#2a2a30'));             // cockpit
    const sh = k.seat ?? 0.42;
    for (const x of [-0.38, 0.38]) parts.push(box(0.4, sh, 0.14, x, top + sh / 2 - 0.01, k.cz - k.cab * 0.3, '#24242a'));
  } else {
    const rl = k.roofLen ?? 0.52;
    parts.push(frustum(bw * 0.88, k.cab, bw * 0.72, k.cab * rl, k.roof, 0, top, k.cz, GLASS, -k.rake));
    parts.push(frustum(bw * 0.72, k.cab * rl, bw * 0.7, k.cab * (rl - 0.04), 0.05, 0, top + k.roof, k.cz - k.rake, k.stripe ? primary : secondary));
    for (const s of [-1, 1]) parts.push(box(0.16, 0.1, 0.1, s * (bw * 0.44 + 0.08), top + 0.18, k.cz + k.cab * 0.38, primary)); // mirrors
    if (k.roofWing) parts.push(box(bw * 0.76, 0.05, 0.3, 0, top + k.roof + 0.07, k.cz - k.rake - (k.cab * rl) / 2 - 0.04, secondary),
      box(0.05, 0.1, 0.26, bw * 0.38, top + k.roof + 0.03, k.cz - k.rake - (k.cab * rl) / 2 - 0.04, secondary), box(0.05, 0.1, 0.26, -bw * 0.38, top + k.roof + 0.03, k.cz - k.rake - (k.cab * rl) / 2 - 0.04, secondary));
    if (k.doors4) for (const s of [-1, 1]) parts.push(box(0.05, k.roof * 0.95, 0.12, s * bw * 0.395, top + k.roof * 0.5, k.cz + 0.05, primary)); // B-pillars: four doors
  }
  if (k.stripe) for (const x of [-0.17, 0.17]) {
    parts.push(box(0.16, 0.02, L * 0.36, x, slabBody ? hoodY(L * 0.29) + 0.025 : top + 0.09, L * 0.29, secondary));
    if (!k.roadster) parts.push(box(0.16, 0.02, k.cab * 0.48, x, top + k.roof + 0.06, k.cz - k.rake, secondary));
    parts.push(box(0.16, 0.02, L * 0.2, x, top + 0.01, -L * 0.36, secondary));
  }
  if (k.fender) { // cycle-style fender plates over the four wheels; the body between them is narrow
    for (const [z, wr] of [[wh.zf, wh.r], [wh.zr, wh.r]]) for (const s of [-1, 1]) {
      const yt = wr * 2 + 0.07, yb = Math.min(top - 0.03, yt - 0.06);
      parts.push(box((wh.w || 0.28) + 0.16, yt - yb, wr * 2 + 0.3, s * wh.x, (yt + yb) / 2, z, primary));
      const x0 = bw / 2 - 0.05, x1 = wh.x - (wh.w || 0.28) / 2 + 0.02; // inner fender wall joins the plate to the (lower) body
      if (x1 - x0 > 0.03) parts.push(box(x1 - x0, yt - y0, wr * 2 + 0.3, s * (x0 + x1) / 2, (yt + y0) / 2, z, primary));
    }
  }
  if (k.hoop) { // roll hoop behind the seats
    const hz = k.cz - k.cab * 0.5 - 0.1;
    for (const x of [-0.42, 0.42]) parts.push(box(0.05, 0.5, 0.05, x, top + 0.25, hz, '#202024'));
    parts.push(box(0.9, 0.05, 0.05, 0, top + 0.5, hz, '#202024'));
  }
  if (k.sidepipe) for (const s of [-1, 1]) parts.push(box(0.07, 0.07, L * 0.4, s * (bw / 2 + 0.04), y0 + 0.04, -0.05, CHROME));
  if (k.chrome) parts.push(box(W * 1.01, 0.07, 0.08, 0, y0 + 0.1, L / 2 + 0.01, CHROME), box(W * 1.01, 0.07, 0.08, 0, y0 + 0.1, -L / 2 - 0.01, CHROME), box(W * 0.8, 0.05, 0.05, 0, y0 + 0.2, L / 2 + 0.02, CHROME));
  if (k.scoop) parts.push(box(0.56, 0.1, 0.9, 0, top + 0.1, L * 0.28, primary), box(0.44, 0.04, 0.5, 0, top + 0.16, L * 0.3, GRILLE));
  if (k.vents) for (const s of [-1, 1]) parts.push(box(0.32, 0.03, 0.46, s * 0.36, hoodY(L * 0.3) + 0.03, L * 0.3, GRILLE));
  if (k.duck) parts.push(box(bw * 0.8, 0.06, 0.34, 0, top + 0.07, -L / 2 + 0.14, primary), box(bw * 0.5, 0.1, 0.04, 0, top - 0.2, -L / 2 - 0.005, GRILLE));
  if (k.haunch) parts.push(box(W * 1.07, h * 0.66, L * 0.32, 0, y0 + h * 0.33 + 0.02, -L * 0.3, primary));
  if (k.lip) parts.push(box(bw * 0.62, 0.05, 0.14, 0, top + 0.05, -L / 2 + 0.2, secondary));
  if (k.intake) for (const s of [-1, 1]) parts.push(box(0.1, h * 0.55, L * 0.15, s * (bw / 2 - 0.01), y0 + h * 0.55, -L * 0.13, GRILLE));
  if (k.deck) {
    parts.push(frustum(bw * 0.72, L * 0.3, bw * 0.5, L * 0.22, 0.1, 0, top, -L * 0.3, primary));
    for (let i = 0; i < 3; i++) parts.push(box(bw * 0.4, 0.02, 0.05, 0, top + 0.105, -L * 0.3 - 0.15 + i * 0.14, GRILLE));
  }
  if (k.fin) parts.push(box(0.04, 0.2, L * 0.26, 0, top + 0.2, -L * 0.3, secondary));
  if (k.splitter) parts.push(box(bw * 1.03, 0.04, 0.3, 0, y0 + 0.03, L / 2 + 0.08, GRILLE), box(bw * 0.7, 0.05, 0.26, 0, y0 + 0.05, -L / 2 - 0.05, GRILLE));
  if (k.wing) {
    const wy = top + 0.34 * k.wing;
    parts.push(box(W * 0.84, 0.06, 0.34, 0, wy, -L / 2 + 0.28, secondary));
    for (const x of [-0.5, 0.5]) parts.push(box(0.06, wy - top, 0.12, x, (wy + top) / 2, -L / 2 + 0.3, '#202024'));
    if (k.wing >= 1) for (const s of [-1, 1]) parts.push(box(0.04, 0.16, 0.4, s * W * 0.42, wy + 0.05, -L / 2 + 0.28, '#202024')); // endplates
  }
  const ww = wh.w || 0.28;
  parts.push(wheel(wh.r, ww, wh.x, wh.r, wh.zr), wheel(wh.r, ww, -wh.x, wh.r, wh.zr));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// unlit head/tail lamps, shown at night (timeOfDay.js); road cars: over the LIGHT/TAIL boxes, F1: endplates + rain light
const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
function lampGeometry(def) {
  const HEAD = '#fffbe6', RED = '#ff1a2a', k = def.look, parts = [];
  if (k.type === 'road') {
    const lp = lampPos(k);
    for (const s of [-1, 1]) {
      parts.push(box(0.38, 0.12, 0.06, s * lp.hx, lp.hy, lp.hz + 0.03, HEAD));
      parts.push(box(0.44, 0.12, 0.06, s * lp.tx, lp.ty, lp.tz - 0.03, RED));
    }
  } else {
    const z = 2.25 + 0.5 * (k.nose - 1) + 0.29;
    for (const s of [-1, 1]) parts.push(box(0.1, 0.12, 0.05, s * 0.95 * k.wing, 0.27, z, HEAD));
    parts.push(box(0.22, 0.14, 0.06, 0, 0.5, -2.14, RED));
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

const F1_WHEELS = { x: 0.86, zf: 1.5, r: 0.34, w: 0.38 };
let unitWheel = null; // one shared front-wheel geometry (r = 1, width = 1), scaled per car

// returns { group, body, wheels, lamps, setColors, dispose }
export function buildCarModel(def, primary, secondary, material) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(bodyGeometry(def, primary, secondary), material);
  group.add(body);
  const wh = def.look.wheels || F1_WHEELS;
  unitWheel ||= wheel(1, 1, 0, 0, 0);
  const wheels = [wh.x, -wh.x].map((x) => {
    const w = new THREE.Mesh(unitWheel, material);
    w.position.set(x, wh.r, wh.zf);
    w.scale.set(wh.w || 0.28, wh.r, wh.r);
    group.add(w);
    return w;
  });
  const lamps = new THREE.Mesh(lampGeometry(def), lampMat);
  lamps.visible = false;
  group.add(lamps);
  return {
    group, body, wheels, lamps,
    setColors(p, s) { body.geometry.dispose(); body.geometry = bodyGeometry(def, p, s); },
    dispose() { body.geometry.dispose(); lamps.geometry.dispose(); group.removeFromParent(); },
  };
}
