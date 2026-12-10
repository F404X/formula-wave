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

// Truncated box: bottom w0 x l0 at y, top w1 x l1 at y+h, top shifted by zTop. Flat-shaded, outward faces.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
export function frustum(w0, l0, w1, l1, h, x, y, z, color, zTop = 0) {
  const v = [[-w0 / 2, 0, -l0 / 2], [w0 / 2, 0, -l0 / 2], [w0 / 2, 0, l0 / 2], [-w0 / 2, 0, l0 / 2],
    [-w1 / 2, h, zTop - l1 / 2], [w1 / 2, h, zTop - l1 / 2], [w1 / 2, h, zTop + l1 / 2], [-w1 / 2, h, zTop + l1 / 2]];
  const cy = h / 2, cz = zTop / 2, pos = [];
  for (const [i, j, k, l] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) {
    let q = [v[i], v[j], v[k], v[l]];
    _a.fromArray(q[1]).sub(_b.fromArray(q[0])); _n.fromArray(q[2]).sub(_b);
    _n.crossVectors(_a, _n);
    const c = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
    if (_n.x * c[0] + _n.y * (c[1] - cy) + _n.z * (c[2] - cz) < 0) q = q.reverse();
    pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return part(g, x, y, z, color);
}

const GLASS = '#1c2633', LIGHT = '#fff3c4', TAIL = '#d3141c', GRILLE = '#141418';

// Road sports car. look: L length, W width, h body height, cab cabin length, cz cabin center z,
// roof roof height, rake roof shift back, wheels {x, zf, zr, r}, roadster, wing, stripe
function roadGeometry(k, primary, secondary) {
  const { L, W, h } = k, y0 = 0.2, top = y0 + h, wh = k.wheels;
  const parts = [
    frustum(W, L, W * 0.97, L * 0.95, h, 0, y0, 0, primary),                                  // body
    frustum(W * 0.97, L * 0.36, W * 0.9, L * 0.3, 0.08, 0, top, L * 0.29, primary, -0.04),      // hood bulge
    box(W * 0.9, 0.14, 0.08, 0, y0 + 0.16, L / 2 - 0.02, GRILLE),                              // grille
    box(0.34, 0.1, 0.06, W / 2 - 0.3, top - 0.12, L * 0.47, LIGHT), box(0.34, 0.1, 0.06, -W / 2 + 0.3, top - 0.12, L * 0.47, LIGHT),
    box(0.4, 0.1, 0.06, W / 2 - 0.28, top - 0.12, -L * 0.475, TAIL), box(0.4, 0.1, 0.06, -W / 2 + 0.28, top - 0.12, -L * 0.475, TAIL),
    box(W * 1.01, 0.08, L * 0.6, 0, y0 + 0.08, 0, secondary),                                  // side skirts / accent
    box(0.12, 0.08, 0.1, 0.35, y0 + 0.06, -L / 2 + 0.02, GRILLE), box(0.12, 0.08, 0.1, -0.35, y0 + 0.06, -L / 2 + 0.02, GRILLE), // exhaust
  ];
  if (k.roadster) {
    parts.push(frustum(W * 0.86, 0.12, W * 0.8, 0.06, 0.3, 0, top, k.cz + k.cab / 2, GLASS, -0.18)); // windshield
    parts.push(box(W * 0.8, 0.05, k.cab * 0.7, 0, top + 0.01, k.cz - 0.1, '#2a2a30'));             // cockpit
    for (const x of [-0.38, 0.38]) parts.push(box(0.4, 0.42, 0.14, x, top + 0.2, k.cz - k.cab * 0.3, '#24242a'));
  } else {
    parts.push(frustum(W * 0.88, k.cab, W * 0.72, k.cab * 0.52, k.roof, 0, top, k.cz, GLASS, -k.rake));
    parts.push(frustum(W * 0.72, k.cab * 0.52, W * 0.7, k.cab * 0.48, 0.05, 0, top + k.roof, k.cz - k.rake, k.stripe ? primary : secondary));
    for (const s of [-1, 1]) parts.push(box(0.16, 0.1, 0.1, s * (W * 0.44 + 0.08), top + 0.18, k.cz + k.cab * 0.38, primary)); // mirrors
  }
  if (k.stripe) for (const x of [-0.17, 0.17]) {
    parts.push(box(0.16, 0.02, L * 0.36, x, top + 0.09, L * 0.29, secondary));
    if (!k.roadster) parts.push(box(0.16, 0.02, k.cab * 0.48, x, top + k.roof + 0.06, k.cz - k.rake, secondary));
    parts.push(box(0.16, 0.02, L * 0.2, x, top + 0.01, -L * 0.36, secondary));
  }
  if (k.wing) {
    const wy = top + 0.34 * k.wing;
    parts.push(box(W * 0.84, 0.06, 0.34, 0, wy, -L / 2 + 0.28, secondary));
    for (const x of [-0.5, 0.5]) parts.push(box(0.06, wy - top, 0.12, x, (wy + top) / 2, -L / 2 + 0.3, '#202024'));
  }
  parts.push(wheel(wh.r, 0.28, wh.x, wh.r, wh.zr), wheel(wh.r, 0.28, -wh.x, wh.r, wh.zr));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// unlit head/tail lamps, shown at night (timeOfDay.js); road cars: over the LIGHT/TAIL boxes, F1: endplates + rain light
const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
function lampGeometry(def) {
  const HEAD = '#fffbe6', RED = '#ff1a2a', k = def.look, parts = [];
  if (k.type === 'road') {
    const top = 0.2 + k.h;
    for (const s of [-1, 1]) {
      parts.push(box(0.38, 0.12, 0.06, s * (k.W / 2 - 0.3), top - 0.12, k.L * 0.47 + 0.03, HEAD));
      parts.push(box(0.44, 0.12, 0.06, s * (k.W / 2 - 0.28), top - 0.12, -k.L * 0.475 - 0.03, RED));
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
