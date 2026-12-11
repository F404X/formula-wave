// Endless free-roam maps: an infinite procedural road, generated chunk by chunk around the car.
//
// Centerline: a smooth random walk of the heading (long straights, gentle bends, now and then an S/zigzag),
// sampled every 2 m into RING-sized typed arrays addressed by an ABSOLUTE sample index (slot = index & MASK).
// The object returned as `track` has the same fields physics/camera/autopilot use on a closed track
// (px, pz, tx, tz, k, n, step, locate) plus per-map road width / barrier / grip.
//
// Streaming: the world is cut into chunks of CH samples (100 m). Each chunk is ONE pooled mesh (preallocated
// typed arrays + draw range; theme.build() writes vertices straight into them). Only chunks from a bit behind the
// car to ~1.15x the fog distance ahead exist; the rest are hidden and their slot is recycled for the next chunk.
// Nothing is ever allocated or disposed while driving: the GPU geometry count is constant (SLOTS + ground).
import * as THREE from 'three';
import { TRACK } from './config.js';

export const SAMPLE = TRACK.SAMPLE_SPACING; // 2 m
export const CH = 50;                       // samples per chunk
export const RING = 2048, MASK = RING - 1;  // 4 km of centerline kept
const SLOTS = 7;
const BEHIND = 40;                          // samples kept behind the car (80 m, room to reverse)

// ---------- small helpers shared with the themes ----------
const _c = new THREE.Color();
// '#rrggbb' -> packed int of the LINEAR colour bytes (vertex colors are linear, like everywhere else in the game)
export function pack(hex) { _c.set(hex); return (Math.round(_c.r * 255) << 16) | (Math.round(_c.g * 255) << 8) | Math.round(_c.b * 255); }
export const shade = (c, f) => (Math.min(255, ((c >> 16) & 255) * f) << 16) | (Math.min(255, ((c >> 8) & 255) * f) << 8) | Math.min(255, (c & 255) * f);
export const mixc = (a, b, t) => {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t, g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t, bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return (r << 16) | (g << 8) | bl;
};
export function mulberry(a) {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// cheap deterministic 0..1 noise from two ints
export const h01 = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------- vertex writer: fills one pooled chunk geometry ----------
// per vertex: position, color (linear bytes), aData = (glow 0..1, window id (0 = none), u, v face coords in metres)
function createWriter(cap) {
  const pos = new Float32Array(cap * 3), col = new Uint8Array(cap * 3), dat = new Float32Array(cap * 4);
  let n = 0;
  const vert = (x, y, z, c, g, s, u, v) => {
    const o = n * 3, d = n * 4;
    pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
    col[o] = (c >> 16) & 255; col[o + 1] = (c >> 8) & 255; col[o + 2] = c & 255;
    dat[d] = g; dat[d + 1] = s; dat[d + 2] = u; dat[d + 3] = v;
    n++;
  };
  const w = {
    pos, col, dat, cap,
    get n() { return n; },
    reset() { n = 0; },
    tri(ax, ay, az, bx, by, bz, cx, cy, cz, c, g = 0) {
      if (n + 3 > cap) return;
      vert(ax, ay, az, c, g, 0, 0, 0); vert(bx, by, bz, c, g, 0, 0, 0); vert(cx, cy, cz, c, g, 0, 0, 0);
    },
    // quad a,b,c,d; (hx,hy,hz) = the side that must face the viewer (winding is fixed up). u0..v1 = window coords of a/c.
    quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, hx, hy, hz, c, g = 0, s = 0, u0 = 0, v0 = 0, u1 = 0, v1 = 0) {
      if (n + 6 > cap) return;
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (nx * hx + ny * hy + nz * hz >= 0) {
        vert(ax, ay, az, c, g, s, u0, v0); vert(bx, by, bz, c, g, s, u1, v0); vert(cx, cy, cz, c, g, s, u1, v1);
        vert(ax, ay, az, c, g, s, u0, v0); vert(cx, cy, cz, c, g, s, u1, v1); vert(dx, dy, dz, c, g, s, u0, v1);
      } else {
        vert(ax, ay, az, c, g, s, u0, v0); vert(dx, dy, dz, c, g, s, u0, v1); vert(cx, cy, cz, c, g, s, u1, v1);
        vert(ax, ay, az, c, g, s, u0, v0); vert(cx, cy, cz, c, g, s, u1, v1); vert(bx, by, bz, c, g, s, u1, v0);
      }
    },
    // same with a colour and a glow value per corner (road strips with baked lamp pools); hint = up
    quadV(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, ca, cb, cc, cd, ga, gb, gc, gd) {
      if (n + 6 > cap) return;
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (ny >= 0) {
        vert(ax, ay, az, ca, ga, 0, 0, 0); vert(bx, by, bz, cb, gb, 0, 0, 0); vert(cx, cy, cz, cc, gc, 0, 0, 0);
        vert(ax, ay, az, ca, ga, 0, 0, 0); vert(cx, cy, cz, cc, gc, 0, 0, 0); vert(dx, dy, dz, cd, gd, 0, 0, 0);
      } else {
        vert(ax, ay, az, ca, ga, 0, 0, 0); vert(dx, dy, dz, cd, gd, 0, 0, 0); vert(cx, cy, cz, cc, gc, 0, 0, 0);
        vert(ax, ay, az, ca, ga, 0, 0, 0); vert(cx, cy, cz, cc, gc, 0, 0, 0); vert(bx, by, bz, cb, gb, 0, 0, 0);
      }
    },
    // upright box centred on (px,pz): hw along the tangent (tx,tz), hd along the right normal, from y0 up by h.
    // faces: bit0 +N, bit1 -N, bit2 +T, bit3 -T, bit4 top. win: window id (>0 draws a window grid on the side faces).
    box(px, pz, tx, tz, hw, hd, y0, h, c, g = 0, win = 0, faces = 31, roof = c) {
      const nx = -tz, nz = tx, y1 = y0 + h;
      const ax = px - tx * hw - nx * hd, az = pz - tz * hw - nz * hd; // (-T,-N)
      const bx = px + tx * hw - nx * hd, bz = pz + tz * hw - nz * hd; // (+T,-N)
      const cx = px + tx * hw + nx * hd, cz = pz + tz * hw + nz * hd; // (+T,+N)
      const dx = px - tx * hw + nx * hd, dz = pz - tz * hw + nz * hd; // (-T,+N)
      const L = 2 * hw, W = 2 * hd;
      if (faces & 1) w.quad(dx, y0, dz, cx, y0, cz, cx, y1, cz, dx, y1, dz, nx, 0, nz, c, g, win, 0, 0, L, h);
      if (faces & 2) w.quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, -nx, 0, -nz, c, g, win, 0, 0, L, h);
      if (faces & 4) w.quad(bx, y0, bz, cx, y0, cz, cx, y1, cz, bx, y1, bz, tx, 0, tz, c, g, win, 0, 0, W, h);
      if (faces & 8) w.quad(ax, y0, az, dx, y0, dz, dx, y1, dz, ax, y1, az, -tx, 0, -tz, c, g, win, 0, 0, W, h);
      if (faces & 16) w.quad(ax, y1, az, bx, y1, bz, cx, y1, cz, dx, y1, dz, 0, 1, 0, roof, g);
    },
    // gable roof prism over a (hw x hd) footprint, ridge along the tangent
    gable(px, pz, tx, tz, hw, hd, y0, rh, c, wall) {
      const nx = -tz, nz = tx, yr = y0 + rh, e = 0.35;
      const ax = px - tx * (hw + e), az = pz - tz * (hw + e), bx = px + tx * (hw + e), bz = pz + tz * (hw + e);
      // two slopes (eaves overhang e), then the two triangular gables
      w.quad(ax - nx * (hd + e), y0, az - nz * (hd + e), bx - nx * (hd + e), y0, bz - nz * (hd + e), bx, yr, bz, ax, yr, az, -nx, 1, -nz, c);
      w.quad(ax + nx * (hd + e), y0, az + nz * (hd + e), bx + nx * (hd + e), y0, bz + nz * (hd + e), bx, yr, bz, ax, yr, az, nx, 1, nz, shade(c, 0.85));
      const gx = px + tx * hw, gz = pz + tz * hw, fx = px - tx * hw, fz = pz - tz * hw;
      if (n + 6 <= cap) {
        // gable triangles: (+T end) and (-T end); orientation fixed through quad()
        w.quad(gx - nx * hd, y0, gz - nz * hd, gx + nx * hd, y0, gz + nz * hd, gx, yr, gz, gx, yr, gz, tx, 0, tz, wall);
        w.quad(fx - nx * hd, y0, fz - nz * hd, fx + nx * hd, y0, fz + nz * hd, fx, yr, fz, fx, yr, fz, -tx, 0, -tz, wall);
      }
    },
    // bakes a template (flat triangle soup, see tplOf in the themes) with rotation about Y, scale, tint, glow
    bake(t, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, tint = 1, g = 0) {
      const m = t.n;
      if (n + m > cap) return;
      const c = Math.cos(ry), s = Math.sin(ry), p = t.pos, k = t.col;
      for (let v = 0, i = 0; v < m; v++, i += 3) {
        const X = p[i] * sx, Y = p[i + 1] * sy, Z = p[i + 2] * sz;
        const o = n * 3, d = n * 4;
        pos[o] = x + X * c + Z * s; pos[o + 1] = y + Y; pos[o + 2] = z - X * s + Z * c;
        const r = k[i] * tint, gg = k[i + 1] * tint, b = k[i + 2] * tint;
        col[o] = r > 255 ? 255 : r; col[o + 1] = gg > 255 ? 255 : gg; col[o + 2] = b > 255 ? 255 : b;
        dat[d] = g; dat[d + 1] = 0; dat[d + 2] = 0; dat[d + 3] = 0;
        n++;
      }
    },
  };
  return w;
}

// triangle soup template from three geometries ([geometry (already placed), '#hex'] pairs); faces pointing straight down are dropped
export function tplOf(parts, cull = true) {
  const pos = [], col = [];
  for (const [g0, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position.array, c = pack(hex);
    const r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255;
    for (let t = 0; t < p.length; t += 9) {
      if (cull) {
        const ax = p[t + 3] - p[t], ay = p[t + 4] - p[t + 1], az = p[t + 5] - p[t + 2], bx = p[t + 6] - p[t], by = p[t + 7] - p[t + 1], bz = p[t + 8] - p[t + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        if (ny < -0.99 * Math.hypot(nx, ny, nz)) continue;
      }
      for (let v = t; v < t + 9; v += 3) { pos.push(p[v], p[v + 1], p[v + 2]); col.push(r, gg, b); }
    }
    g.dispose(); if (g !== g0) g0.dispose();
  }
  return { pos: new Float32Array(pos), col: new Uint8Array(col), n: pos.length / 3 };
}

// ---------- material: Lambert + per-vertex glow + procedural lit windows ----------
const HASH = /* glsl */`
float hsh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;
// window id = type*1000 + seed (type 1 house, 2 shop, 3 apartment/tower); u,v = metres on the facade
const WINDOWS = /* glsl */`
  float winGlow = 0.0;
  if (vData.y > 0.5) {
    float ty = floor(vData.y / 1000.0), sd = vData.y - ty * 1000.0;
    vec2 cell = ty < 1.5 ? vec2(2.7, 2.8) : vec2(3.1, 3.5);
    vec2 q = vData.zw / cell, id = floor(q), f = fract(q);
    float hv = hsh(id + sd * 7.31), hc = hsh(id.yx * 1.7 + sd * 3.17);
    float ground = step(id.y, 0.5) * step(1.5, ty);              // shop front: one wide lit window
    vec2 lo = mix(vec2(0.2, 0.26), vec2(0.07, 0.16), ground), hi = mix(vec2(0.8, 0.78), vec2(0.93, 0.8), ground);
    float win = step(lo.x, f.x) * step(f.x, hi.x) * step(lo.y, f.y) * step(f.y, hi.y);
    win *= 1.0 - smoothstep(0.3, 0.55, fwidth(q.x) + fwidth(q.y));    // far away: plain wall, no shimmering
    float lit = step(mix(0.58, 0.25, ground), hv);
    vec3 warm = mix(vec3(1.0, 0.8, 0.42), vec3(0.62, 0.86, 1.0), step(0.86, hc));
    warm = mix(warm, vec3(1.0, 0.55, 0.78), step(0.95, hc));
    vec3 wc = mix(vec3(0.015, 0.025, 0.05), warm, lit);
    diffuseColor.rgb = mix(diffuseColor.rgb, wc, win);
    winGlow = win * lit;
  }`;
export function makeWorldMaterial(windows) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 aData;\nvarying vec4 vData;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvData = aData;');
    sh.fragmentShader = 'varying vec4 vData;\n' + HASH + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${windows ? WINDOWS : 'float winGlow = 0.0;'}
      float gl = clamp(max(vData.x, winGlow), 0.0, 1.0);
      totalEmissiveRadiance += diffuseColor.rgb * gl;
      diffuseColor.rgb *= 1.0 - gl;`);
  };
  return m;
}

// ---------- no-op lap timer so the main loop needs no special cases ----------
export function createEndlessTimer() {
  return { time: 0, lap: 1, nextCp: 0, valid: true, events: [], splits: [], get running() { return false; }, set running(_) {}, update() {}, reset() {}, invalidate() {} };
}

// ---------- the world ----------
// theme: { halfWidth, barrier, gripMul, dirt, fogFar, extent, cap, windows, ground, gen, tod, setup(ctx) -> { build(w, c), update(dt, car), dispose() } }
export function buildEndless(def, theme, opts = {}) {
  const car = opts.car;
  const px = new Float32Array(RING), pz = new Float32Array(RING), tx = new Float32Array(RING), tz = new Float32Array(RING), k = new Float32Array(RING);
  let seed = 0, rnd = mulberry(1), head = 0;
  let gx = 0, gz = 0, gh0 = 0, evKind = 0, evPos = 0, evLen = 0, evA = 0, zigLeft = 0, zigSign = 1; // generator state

  // ----- centerline generator -----
  const G = theme.gen;
  const rr = (a) => a[0] + rnd() * (a[1] - a[0]);
  const pickSign = () => (rnd() < Math.min(0.9, Math.max(0.1, 0.5 + gh0 * 0.6)) ? 1 : -1); // + = turn left; drifts back towards straight ahead
  function bend(A) {
    const L = Math.max(G.minBend, (Math.PI * Math.abs(A) * G.rmin) / 2) + rnd() * G.bendVar; // peak curvature <= 1/rmin
    evKind = 1; evA = A; evLen = Math.round(L / SAMPLE) * SAMPLE;
  }
  function nextEvent() {
    if (zigLeft > 0) { zigLeft--; zigSign = -zigSign; bend(zigSign * rr(G.zigA)); return; }
    if (evKind !== 0) { evKind = 0; evA = 0; evLen = Math.round((head === 0 ? 160 : rr(G.straight)) / SAMPLE) * SAMPLE; return; }
    if (rnd() < G.zigChance) { zigLeft = 1 + Math.floor(rnd() * 3); zigSign = pickSign(); bend(zigSign * rr(G.zigA)); }
    else bend(pickSign() * rr(G.bendA));
  }
  function genOne() {
    if (evPos >= evLen) { gh0 += evA; evPos = 0; nextEvent(); }
    let h = gh0, kk = 0, hm = gh0;
    if (evA !== 0) {
      const f = (Math.PI * evPos) / evLen, fm = Math.min(Math.PI, (Math.PI * (evPos + SAMPLE / 2)) / evLen);
      h = gh0 + evA * 0.5 * (1 - Math.cos(f)); kk = ((evA * Math.PI) / (2 * evLen)) * Math.sin(f); hm = gh0 + evA * 0.5 * (1 - Math.cos(fm));
    }
    const s = head & MASK;
    px[s] = gx; pz[s] = gz; tx[s] = Math.sin(h); tz[s] = Math.cos(h); k[s] = kk;
    gx += Math.sin(hm) * SAMPLE; gz += Math.cos(hm) * SAMPLE; evPos += SAMPLE; head++;
  }
  const ensureGen = (i) => { while (head <= i) genOne(); };

  // ----- track interface -----
  const track = {
    def, endless: true, n: RING, step: SAMPLE, px, pz, tx, tz, k, checkpoints: [], sectors: [], length: Infinity,
    halfWidth: theme.halfWidth, barrier: theme.barrier, gripMul: theme.gripMul, dirt: !!theme.dirt,
    get seed() { return seed; }, get head() { return head; },
    // nearest centerline point around `hint` (absolute sample index); same outputs as track.js locate()
    locate(x, z, hint, out) {
      const lo = Math.max(0, head - RING + 8), hi = head - 2;
      const h = hint < lo ? lo : hint > hi ? hi : hint;
      let best = -1, bd = Infinity;
      const W = TRACK.SEARCH_WINDOW;
      for (let i = Math.max(lo, h - W), e = Math.min(hi, h + W); i <= e; i++) {
        const s = i & MASK, dx = x - px[s], dz = z - pz[s], d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = i; }
      }
      const lim = theme.barrier + 12;
      out.global = false;
      if (best < 0 || bd > lim * lim) { // teleported (debug) or far off: scan everything we still hold
        out.global = true;
        for (let i = lo; i <= hi; i++) { const s = i & MASK, dx = x - px[s], dz = z - pz[s], d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = i; } }
      }
      let i0 = best, i1 = best + 1;
      let t = projT(i0, i1, x, z);
      if (t < 0 && best > lo) { i1 = best; i0 = best - 1; t = projT(i0, i1, x, z); }
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const a = i0 & MASK, b = i1 & MASK;
      const cx = px[a] + (px[b] - px[a]) * t, cz = pz[a] + (pz[b] - pz[a]) * t;
      const tX = tx[a] + (tx[b] - tx[a]) * t, tZ = tz[a] + (tz[b] - tz[a]) * t, tl = Math.hypot(tX, tZ);
      out.idx = i0; out.t = t;
      out.nx = -tZ / tl; out.nz = tX / tl;
      out.d = (x - cx) * out.nx + (z - cz) * out.nz;
      out.dist = Math.abs(out.d);
      return out;
    },
    distance(c) { return Math.max(0, (c.idx + c.loc.t - TRACK.GRID_OFFSET) * SAMPLE); }, // metres driven along the road
  };
  function projT(a, b, x, z) {
    const A = a & MASK, B = b & MASK, sx = px[B] - px[A], sz = pz[B] - pz[A];
    return ((x - px[A]) * sx + (z - pz[A]) * sz) / (sx * sx + sz * sz);
  }

  // ----- scene -----
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fc4d8);
  scene.fog = new THREE.Fog(0x9fc4d8, 60, theme.fogFar);
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a6a3a, 2.2));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);

  const mat = makeWorldMaterial(theme.windows);
  const groundGeo = new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshLambertMaterial({ color: theme.ground });
  const gp = theme.groundPatches; // optional soft colour patches from world position (no texture)
  if (gp) groundMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vGW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = 'varying vec2 vGW;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( diffuse, opacity );
      float gn = sin(vGW.x * 0.045) * sin(vGW.y * 0.05) + 0.6 * sin(vGW.x * 0.13 + 1.3) * sin(vGW.y * 0.11 + 0.7) + 0.35 * sin(vGW.x * 0.31) * sin(vGW.y * 0.27 + 2.0);
      diffuseColor.rgb *= 1.0 + ${gp.toFixed(3)} * floor(gn * 2.0 + 0.5);`);
  };
  const ground = new THREE.Mesh(groundGeo, groundMat);
  scene.add(ground);

  const inst = theme.setup({ scene, track, MASK, CH, SAMPLE, seedOf: () => seed });

  // pooled chunk meshes
  const slots = [];
  for (let i = 0; i < SLOTS; i++) {
    const w = createWriter(theme.cap);
    const geo = new THREE.BufferGeometry();
    const aP = new THREE.BufferAttribute(w.pos, 3).setUsage(THREE.DynamicDrawUsage);
    const aC = new THREE.BufferAttribute(w.col, 3, true).setUsage(THREE.DynamicDrawUsage);
    const aD = new THREE.BufferAttribute(w.dat, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', aP); geo.setAttribute('color', aC); geo.setAttribute('aData', aD);
    geo.boundingSphere = new THREE.Sphere();
    geo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false; mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    slots.push({ w, geo, mesh, aP, aC, aD, chunk: -1, ready: false, phase: 0 });
  }
  const stats = { builds: 0, lastBuildMs: 0, maxBuildMs: 0, active: 0, maxVerts: 0, cap: theme.cap };

  // A chunk is built in theme.phases steps (one per frame when nothing is urgent) so a slow phone never gets one long hitch;
  // its mesh only becomes visible once every phase is done, long before the car gets there.
  let building = null;
  const slotOf = (c) => { for (const q of slots) if (q.chunk === c) return q; return null; };
  const has = (c) => slotOf(c) !== null, ready = (c) => { const q = slotOf(c); return q !== null && q.ready; };
  function startBuild(c) {
    let s = null;
    for (const q of slots) if (q.chunk < 0) { s = q; break; }
    if (!s) return;
    ensureGen((c + 1) * CH + 40);
    s.chunk = c; s.ready = false; s.phase = 0; s.w.reset(); building = s;
  }
  function stepBuild() {
    const s = building, t0 = performance.now(), w = s.w;
    const more = inst.build(w, s.chunk, s.phase++);
    if (!more) {
      const n = w.n, c = s.chunk;
      s.geo.setDrawRange(0, n);
      for (const [a, size] of [[s.aP, 3], [s.aC, 3], [s.aD, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
      const mid = (c * CH + CH / 2) & MASK;
      s.geo.boundingSphere.center.set(px[mid], 8, pz[mid]);
      s.geo.boundingSphere.radius = CH * SAMPLE * 0.5 + 30 + theme.extent + 20;
      s.mesh.visible = true; s.ready = true; building = null;
      stats.maxVerts = Math.max(stats.maxVerts, n); stats.builds++;
    }
    stats.lastBuildMs = performance.now() - t0; stats.maxBuildMs = Math.max(stats.maxBuildMs, stats.lastBuildMs);
  }
  const aheadSamples = Math.ceil((theme.fogFar * 1.15) / SAMPLE);

  // keeps the chunk window [car - BEHIND, car + ahead] built and everything else recycled; called every frame
  function update(c, all = false) {
    const idx = Math.max(0, c.idx);
    ensureGen(idx + aheadSamples + 2 * CH + 40);
    const cLo = Math.max(0, Math.floor((idx - BEHIND) / CH)), cHi = Math.floor((idx + aheadSamples) / CH), cCar = Math.floor(idx / CH);
    let active = 0;
    for (const q of slots) {
      if (q.chunk >= 0 && (q.chunk < cLo || q.chunk > cHi)) { if (q === building) building = null; q.chunk = -1; q.ready = false; q.mesh.visible = false; }
      if (q.ready) active++;
    }
    stats.active = active;
    const missing = () => { for (let q = cCar; q <= cHi; q++) if (!has(q)) return q; for (let q = cCar - 1; q >= cLo; q--) if (!has(q)) return q; return -1; };
    const urgent = () => !ready(cCar) || !ready(cCar + 1); // the car is about to see it: finish now
    let guard = 60;
    do {
      if (!building) { const m = missing(); if (m < 0) break; startBuild(m); if (!building) break; }
      stepBuild();
    } while (guard-- > 0 && (all ? (building || missing() >= 0) : urgent()));
  }

  function reset(newSeed) {
    seed = (newSeed ?? (Math.random() * 4294967296)) >>> 0;
    rnd = mulberry(seed);
    head = 0; gx = gz = gh0 = 0; evKind = 1; evPos = evLen = 0; evA = 0; zigLeft = 0;
    for (const q of slots) { q.chunk = -1; q.ready = false; q.mesh.visible = false; }
    building = null;
    inst.reset?.(seed);
    update({ idx: TRACK.GRID_OFFSET }, true); // build the whole start window now
  }
  track.reset = reset;
  track.update = update;
  track.stats = stats;
  track.slots = SLOTS;
  reset(opts.seed);

  const snap = (v) => Math.round(v / 100) * 100;
  const decor = {
    update(dt, cam) {
      if (car) update(car);
      ground.position.set(snap(cam.position.x), 0, snap(cam.position.z));
      inst.update?.(dt, car, cam);
    },
    dispose() {},
  };
  const world = {
    scene, sun,
    dispose() {
      for (const q of slots) { q.geo.dispose(); q.mesh.removeFromParent(); }
      mat.dispose(); groundGeo.dispose(); groundMat.dispose();
      inst.dispose?.();
    },
  };
  return { track, world, decor };
}
