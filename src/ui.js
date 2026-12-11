// Icon / image based selectors: inline SVG icons (no external assets), track thumbnails drawn from the spline,
// car previews rendered with a tiny offscreen WebGL renderer, and the menu builders (modes, tracks, drift options).
import * as THREE from 'three';
import { buildCarModel } from './carModel.js';
import { tl } from './i18n.js';

// ---------- icons (24x24, stroke = currentColor) ----------
const S = (inner, fill) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${inner}</svg>`;
const rays = (r0, r1, n = 8) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return `M${(12 + c * r0).toFixed(1)} ${(12 + s * r0).toFixed(1)}L${(12 + c * r1).toFixed(1)} ${(12 + s * r1).toFixed(1)}`; }).join('');
const bars = (n, star) => S([0, 1, 2, 3].map((i) => `<rect x="${3 + i * 5}" y="${17 - i * 4.2}" width="3.4" height="${4 + i * 4.2}" rx="0.8" fill="currentColor" stroke="none" opacity="${i < n ? 1 : 0.22}"/>`).join('') + (star ? '<path d="M20 2l.8 1.9 1.9.8-1.9.8L20 7.4l-.8-1.9-1.9-.8 1.9-.8z" fill="currentColor" stroke="none"/>' : ''));

export const ICONS = {
  help: S('<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.600 2.600 0 1 1 3.600 2.400c-.8.4-1.100 1-1.100 1.800M12 17.200v.1"/>'),
  // modes
  bolt: S('<path d="M13 2L4.5 13.5H11L10 22l9-12h-6.5z"/>'),
  flag: S('<path d="M5 21V3"/><path d="M5 4h13l-2.5 4 2.5 4H5"/>'),
  infinity: S('<path d="M7 8a4 4 0 100 8c4 0 6-8 10-8a4 4 0 110 8c-4 0-6-8-10-8z"/>'),
  drift: S('<rect x="10" y="2.5" width="6.5" height="11" rx="2" transform="rotate(28 13 8)"/><path d="M3 21c5-1 9-4.5 10.5-9M7 22c5-1 9-4.5 10.5-9"/><circle cx="4.5" cy="15" r="1.4"/><circle cx="2.8" cy="18.2" r="1"/>'),
  city: S('<path d="M3 21V10h5v11M8 21V4h7v17M15 21V12h6v9M3 21h18"/><path d="M10.5 8h2M10.5 12h2M10.5 16h2M17 15.5h2" />'),
  // time of day
  dawn: S('<path d="M5 17a7 7 0 0114 0M2 17h20M12 3v3M4.6 8.6l1.8 1.8M19.4 8.6l-1.8 1.8M8 20.5l4 -2.7 4 2.7"/>'),
  morning: S(`<circle cx="12" cy="12" r="4"/><path d="${rays(7, 9.2, 8)}"/>`),
  afternoon: S(`<circle cx="12" cy="12" r="5"/><path d="${rays(7.5, 10.5, 12)}"/>`),
  sunset: S('<path d="M5 15a7 7 0 0114 0M2 15h20M7 19h10M10 22h4M12 2v3M4.6 6.6l1.8 1.8M19.4 6.6l-1.8 1.8"/>'),
  night: S('<path d="M20 14.5A8.5 8.5 0 119.5 4a7 7 0 0010.5 10.5z"/><path d="M18 3v3M16.5 4.5h3"/>'),
  real: S('<circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2"/>'),
  vapor: S('<circle cx="12" cy="9" r="6"/><path d="M5.5 8.5h13M6.5 11.5h11M8 14.3h8" stroke-width="1.2"/><path d="M2 20h20M6 20l-3 2M12 20v2M18 20l3 2" />'),
  // options
  globe: S('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
  quality: S('<path d="M12 3l2.5 6 6.5.5-5 4.3 1.6 6.4L12 16.8 6.4 20.2 8 13.8 3 9.5 9.5 9z"/>'),
  q_low: bars(1), q_medium: bars(2), q_high: bars(3), q_ultra: bars(4, true),
  aa: S('<path d="M3 20L21 4" stroke-dasharray="1.2 2.6"/><path d="M3 12c4 0 5-4 9-4s5 4 9 4"/><path d="M4 21h5l-1-3zM14 21h6" opacity=".6"/>'),
  ghost: S('<path d="M5 21V11a7 7 0 0114 0v10l-2.6-2-2.2 2-2.2-2-2.2 2L7.6 19z"/><circle cx="9.5" cy="11" r="1.1" fill="currentColor"/><circle cx="14.5" cy="11" r="1.1" fill="currentColor"/>'),
  sound: S('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>'),
  mute: S('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  gyro: S('<rect x="7" y="2.5" width="10" height="19" rx="2" transform="rotate(-22 12 12)"/><path d="M3 8a10 10 0 013-3.5M21 16a10 10 0 01-3 3.5"/>'),
  invert: S('<path d="M4 8h14l-3-3M20 16H6l3 3"/>'),
  sens: S('<path d="M4 18a9 9 0 0116 0"/><path d="M12 18l4-7"/><circle cx="12" cy="18" r="1.3" fill="currentColor"/>'),
  sens_high: S('<path d="M4 18a9 9 0 0116 0"/><path d="M12 18l5-4"/><circle cx="12" cy="18" r="1.3" fill="currentColor"/>'),
  sens_medium: S('<path d="M4 18a9 9 0 0116 0"/><path d="M12 18V8"/><circle cx="12" cy="18" r="1.3" fill="currentColor"/>'),
  sens_low: S('<path d="M4 18a9 9 0 0116 0"/><path d="M12 18l-5-4"/><circle cx="12" cy="18" r="1.3" fill="currentColor"/>'),
  calib: S('<circle cx="12" cy="12" r="6.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'),
  size_s: S('<rect x="8" y="8" width="8" height="8" rx="2"/>'),
  size_m: S('<rect x="6" y="6" width="12" height="12" rx="3"/>'),
  size_l: S('<rect x="3" y="3" width="18" height="18" rx="4"/>'),
  th_classic: S('<rect x="4" y="4" width="16" height="16" rx="4" stroke-width="1.4" opacity=".9"/><path d="M10 8l5 4-5 4z" fill="currentColor"/>'),
  th_neon: S('<rect x="4" y="4" width="16" height="16" rx="4"/><rect x="2" y="2" width="20" height="20" rx="6" opacity=".35"/><path d="M10 8l5 4-5 4z"/>'),
  th_solid: S('<rect x="4" y="4" width="16" height="16" rx="4" fill="currentColor"/><path d="M10 8l5 4-5 4z" fill="#111" stroke="none"/>'),
  th_ghost: S('<rect x="4" y="4" width="16" height="16" rx="4" stroke-dasharray="2 3"/>'),
  steer_buttons: S('<rect x="2.5" y="7" width="9" height="10" rx="2"/><rect x="12.5" y="7" width="9" height="10" rx="2"/><path d="M8 10l-2 2 2 2M16 10l2 2-2 2"/>'),
  steer_stick: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2"/>'),
  fullscreen: S('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  back: S('<path d="M10 5l-7 7 7 7M3 12h18"/>'),
  play: S('<path d="M7 4l13 8-13 8z"/>', true),
  garage: S('<path d="M2 12l2-5h16l2 5v6h-3v-2H5v2H2z"/><circle cx="7" cy="14" r="1" fill="currentColor"/><circle cx="17" cy="14" r="1" fill="currentColor"/>'),
  gear: S('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  clock: S('<circle cx="12" cy="13" r="8"/><path d="M12 8.5V13l3 2M9 2h6"/>'),
  target: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
  prev: S('<path d="M15 5l-7 7 7 7"/>'), next: S('<path d="M9 5l7 7-7 7"/>'),
  // trails
  trail_none: S('<circle cx="12" cy="12" r="8"/><path d="M6.4 6.4l11.2 11.2"/>'),
  trail_fire: S('<path d="M12 2c1 4 6 6 6 12a6 6 0 01-12 0c0-3 2-4 3-7 1.2 1 2 2 2.2 3.5C12 8 12 5 12 2z"/>'),
  trail_rainbow: S('<path d="M3 19a9 9 0 0118 0M6 19a6 6 0 0112 0M9 19a3 3 0 016 0"/>'),
  trail_sparkles: S('<path d="M10 3l1.7 5.3L17 10l-5.3 1.7L10 17l-1.7-5.3L3 10l5.3-1.7zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z"/>'),
  trail_neon: S('<path d="M3 17c5 0 5-10 9-10s4 10 9 10" /><path d="M3 20c5 0 5-10 9-10s4 10 9 10" opacity=".4"/>'),
  trail_ice: S('<path d="M12 2v20M4 7l16 10M20 7L4 17M9 4l3 2 3-2M9 20l3-2 3 2"/>'),
  trail_electric: S('<path d="M13 2L5 13h5.5L9 22l9-12h-5.5z"/>'),
  trail_bubbles: S('<circle cx="9" cy="14" r="5"/><circle cx="17" cy="8" r="3"/><circle cx="18" cy="17" r="2"/><path d="M7 12a3 3 0 012-2" opacity=".6"/>'),
  trail_hearts: S('<path d="M12 20S3 14.5 3 8.8A4.6 4.6 0 0112 7a4.6 4.6 0 019 1.8C21 14.5 12 20 12 20z"/>'),
  // languages (simplified flags)
  flag_pt: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="2" fill="#1c9a4a"/><path d="M12 6l9 6-9 6-9-6z" fill="#ffd400"/><circle cx="12" cy="12" r="3.4" fill="#2a4fb8"/></svg>',
  flag_en: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="2" fill="#26357a"/><path d="M1 4l22 16M23 4L1 20" stroke="#fff" stroke-width="3"/><path d="M1 4l22 16M23 4L1 20" stroke="#d3202c" stroke-width="1"/><path d="M12 4v16M1 12h22" stroke="#fff" stroke-width="5"/><path d="M12 4v16M1 12h22" stroke="#d3202c" stroke-width="3"/></svg>',
};
export const icon = (name) => ICONS[name] || '';
// <i data-ic="name"></i> placeholders -> inline svg
export function hydrateIcons(root = document) {
  root.querySelectorAll('i[data-ic]').forEach((el) => { if (!el.firstChild) el.innerHTML = icon(el.dataset.ic); });
}

// ---------- track thumbnails ----------
const hue = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const GRAD = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

function sceneArt(kind, id) {
  const r = rnd(hue(id) * 7 + 11);
  if (kind === 'forest') {
    let trees = '';
    for (let i = 0; i < 16; i++) { const x = 4 + i * 10 + r() * 6, s = 12 + r() * 14, y = 80 - r() * 8; trees += `<path d="M${x} ${y - s * 1.7}l${s * 0.5} ${s * 1.2}h-${s * 0.25}l${s * 0.38} ${s * 0.8}h-${s * 1.26}l${s * 0.38}-${s * 0.8}h-${s * 0.25}z" fill="${i % 2 ? '#1d5a45' : '#2a7a58'}"/>`; }
    return `${GRAD('g' + id, '#f6a8b8', '#b8e0c8')}<rect width="160" height="100" fill="url(#g${id})"/><circle cx="118" cy="30" r="14" fill="#fff3c4" opacity=".9"/><path d="M0 70q30-18 60-6t100-10v46H0z" fill="#3c8a62"/>${trees}<path d="M70 100q8-28 14-30 6 2 14 30z" fill="#555a66"/>`;
  }
  // city skyline
  const night = kind === 'city';
  let b = '';
  for (let i = 0; i < 13; i++) {
    const w = 10 + r() * 10, h = 22 + r() * 48, x = i * 12.5 + r() * 3, c = night ? ['#1a1038', '#26134a', '#150a2c'][i % 3] : ['#2b1556', '#3a1c70', '#26124a'][i % 3];
    b += `<rect x="${x}" y="${92 - h}" width="${w}" height="${h}" fill="${c}"/>`;
    for (let j = 0; j < h / 8 - 1; j++) if (r() > 0.45) b += `<rect x="${x + 2 + r() * (w - 6)}" y="${92 - h + 4 + j * 8}" width="2.4" height="2.6" fill="${night ? '#ffe14d' : r() > 0.5 ? '#2de2e6' : '#ff4fa3'}"/>`;
  }
  const sky = night ? ['#0a0420', '#4a1170'] : ['#ff4fa3', '#ffd27a'];
  return `${GRAD('g' + id, sky[0], sky[1])}<rect width="160" height="100" fill="url(#g${id})"/>${night ? '<circle cx="120" cy="26" r="9" fill="#e8eeff"/>' : '<circle cx="80" cy="46" r="26" fill="#ffe14d" opacity=".9"/>'}${b}<path d="M0 92h160v8H0z" fill="#16082e"/><path d="M0 95h160" stroke="#ff4fa3" stroke-width="1.2"/>`;
}

export function trackThumb(def, outline) {
  const h = hue(def.id);
  if (!outline) return `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${sceneArt(def.open ? 'opencity' : def.kind || 'forest', def.id)}</svg>`;
  const sc = def.scenery || {}, ground = typeof sc.ground === 'number' ? '#' + sc.ground.toString(16).padStart(6, '0') : `hsl(${(h + 120) % 360} 40% 26%)`;
  const pts = outline.pts, sz = 78, ox = 80 - sz / 2, oy = 50 - sz / 2;
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(ox + x * sz).toFixed(1)} ${(oy + y * sz).toFixed(1)}`).join('') + 'Z';
  const [sx, sy] = pts[0], [nx, ny] = pts[3];
  const ang = (Math.atan2(ny - sy, nx - sx) * 180) / Math.PI;
  const id = 'tg' + def.id;
  let grid = '';
  for (let i = 0; i <= 8; i++) grid += `<path d="M${i * 20} 0V100M0 ${i * 12.5}H160" />`;
  return `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${GRAD(id, `hsl(${h} 55% 16%)`, ground)}<filter id="${id}f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter></defs>
<rect width="160" height="100" fill="url(#${id})"/><g stroke="#fff" stroke-opacity=".07" stroke-width=".6">${grid}</g>
<path d="${d}" fill="none" stroke="hsl(${(h + 180) % 360} 100% 65%)" stroke-width="7" stroke-linejoin="round" opacity=".55" filter="url(#${id}f)"/>
<path d="${d}" fill="none" stroke="#0c0c12" stroke-width="6.4" stroke-linejoin="round"/>
<path d="${d}" fill="none" stroke="#e9e9f0" stroke-width="4.4" stroke-linejoin="round"/>
<path d="${d}" fill="none" stroke="#3a3c46" stroke-width="3.2" stroke-linejoin="round"/>
<g transform="translate(${(ox + sx * sz).toFixed(1)} ${(oy + sy * sz).toFixed(1)}) rotate(${ang.toFixed(0)})"><rect x="-1" y="-4.5" width="2" height="9" fill="#fff"/><rect x="-1" y="-4.5" width="2" height="3" fill="#111"/><rect x="-1" y="1.5" width="2" height="3" fill="#111"/></g></svg>`;
}

// ---------- car previews (own small WebGL renderer, created on first use) ----------
let pr = null;
const thumbCache = new Map();
function previewRig() {
  if (pr) return pr;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(288, 162, false); renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404060, 2.6));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.6); key.position.set(-4, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff7ad8, 1.2); rim.position.set(5, 3, -6); scene.add(rim);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const cam = new THREE.PerspectiveCamera(30, 288 / 162, 0.5, 100);
  pr = { renderer, scene, mat, cam, canvas };
  return pr;
}
export function carThumb(def, c1, c2) {
  const key = `${def.id}|${c1}|${c2}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  let url = '';
  try {
    const { renderer, scene, mat, cam } = previewRig();
    const m = buildCarModel(def, c1, c2, mat);
    m.wheels.forEach((w) => (w.rotation.y = -0.2));
    scene.add(m.group);
    m.group.rotation.y = 0.75;
    const box = new THREE.Box3().setFromObject(m.group), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() * 0.5;
    const dist = r / Math.sin((cam.fov * Math.PI) / 360) * 0.62;
    cam.position.set(c.x + dist * 0.3, c.y + dist * 0.32, c.z + dist * 0.9);
    cam.lookAt(c.x, c.y - r * 0.05, c.z);
    renderer.render(scene, cam);
    url = renderer.domElement.toDataURL('image/png');
    scene.remove(m.group); m.dispose();
  } catch { /* no WebGL for previews: fall back to a plain swatch */ }
  thumbCache.set(key, url);
  return url;
}
export function carThumbCss(url, c1, c2) { return url ? `url(${url})` : `linear-gradient(135deg, ${c1}, ${c2})`; }

// ---------- menu builders ----------
const fmtKm = (m) => (m / 1000).toFixed(1).replace(/\.0$/, '') + ' km';

// api: { modes, tracksOf, trackOutline, DRIFT_SESSIONS, mode, track, driftSession, selectMode, selectTrack, selectDriftSession }
export function createMenuUi(api) {
  const $ = (id) => document.getElementById(id);
  const elModes = $('m-modes'), elTracks = $('m-tracks'), elDrift = $('m-driftopt');
  const thumbs = new Map();
  let builtMode = null;

  elModes.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) api.selectMode(b.dataset.mode); });
  elTracks.addEventListener('click', (e) => { const b = e.target.closest('[data-track]'); if (b) api.selectTrack(b.dataset.track); });
  elDrift.addEventListener('click', (e) => { const b = e.target.closest('[data-session]'); if (b) api.selectDriftSession(b.dataset.session); });

  function refresh() {
    const mode = api.mode;
    elModes.innerHTML = api.modes.map((m) => `<button data-mode="${m.id}" class="${m.id === mode ? 'on' : ''}" title="${tl(m.desc)}" aria-label="${tl(m.name)}" aria-pressed="${m.id === mode}">${icon(m.icon)}<small>${tl(m.name)}</small></button>`).join('');
    const list = api.tracksOf(mode);
    if (builtMode !== mode || elTracks.children.length !== list.length) {
      builtMode = mode;
      elTracks.innerHTML = list.map((d) => {
        let th = thumbs.get(d.id);
        if (!th) thumbs.set(d.id, (th = trackThumb(d, api.trackOutline(d.id))));
        const km = api.trackOutline(d.id)?.length;
        return `<button class="tcard" data-track="${d.id}" title="${tl(d.name)}" aria-label="${tl(d.name)}"><span class="timg">${th}</span><span class="tcap"><b>${tl(d.name)}</b>${km ? `<em>${fmtKm(km)}</em>` : ''}</span></button>`;
      }).join('');
    }
    elTracks.querySelectorAll('.tcard').forEach((b) => b.classList.toggle('on', b.dataset.track === api.track));
    elTracks.querySelector('.tcard.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    elTracks.querySelectorAll('.tcap b').forEach((el, i) => { el.textContent = tl(list[i].name); });
    const drift = mode === 'drift';
    elDrift.classList.toggle('hidden', !drift);
    if (drift) {
      elDrift.innerHTML = api.DRIFT_SESSIONS.map((s) => `<button data-session="${s.id}" class="${s.id === api.driftSession ? 'on' : ''}" title="${tl(s.label)}">${icon(s.kind === 'time' ? 'clock' : s.kind === 'free' ? 'infinity' : 'target')}<small>${tl(s.label)}</small></button>`).join('');
    }
  }
  return { refresh };
}

// garage: strip of car previews
export function buildCarStrip(el, cars, currentId, colorsOf) {
  el.innerHTML = cars.map((c) => {
    const [a, b] = colorsOf(c.id);
    return `<button class="ccard ${c.id === currentId ? 'on' : ''}" data-car="${c.id}" title="${c.name}" aria-label="${c.name}"><span class="cimg" style="background-image:${carThumbCss('', a, b)}" data-pending="1"></span><small>${c.name}</small></button>`;
  }).join('');
  // previews render lazily, a few per frame, so the garage opens instantly
  const pend = [...el.querySelectorAll('.cimg[data-pending]')];
  const cur = pend.findIndex((p) => p.parentElement.dataset.car === currentId);
  if (cur > 0) pend.unshift(...pend.splice(cur, 1));
  const step = () => {
    const t0 = performance.now();
    while (pend.length && performance.now() - t0 < 12) {
      const span = pend.shift(), id = span.parentElement.dataset.car, def = cars.find((c) => c.id === id), [a, b] = colorsOf(id);
      if (!span.isConnected) continue;
      span.style.backgroundImage = carThumbCss(carThumb(def, a, b), a, b); span.removeAttribute('data-pending');
    }
    if (pend.length && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  el.querySelector('.ccard.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
