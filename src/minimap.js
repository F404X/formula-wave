// Floating track map: north-up (never rotates), no background. The outline is drawn once into an
// offscreen canvas; each frame only blits it and draws the car dot.
const LINE = 'rgba(255,255,255,0.9)', SHADOW = 'rgba(0,0,0,0.65)', DOT = '#ffd400';

export function createMinimap(canvas) {
  const ctx = canvas.getContext('2d');
  const face = document.createElement('canvas');
  let track = null, overview = null, S = 0, scale = 1, ox = 0, oy = 0, lastX = NaN, lastZ = NaN;

  // world -> map. Screen right = -x and up = +z keeps the map unmirrored (the car's right is -x at yaw 0).
  const mx = (x) => ox - x * scale, my = (z) => oy - z * scale;

  function draw() {
    if (!track && !overview) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), css = canvas.clientWidth;
    if (!css) return;
    S = Math.round(css * dpr);
    canvas.width = face.width = S; canvas.height = face.height = S;
    if (overview) { // open world: the map draws itself (city blocks / roads)
      const o = overview, pad = S * 0.04;
      scale = (S - 2 * pad) / Math.max(o.x1 - o.x0, o.z1 - o.z0);
      ox = S / 2 + ((o.x0 + o.x1) / 2) * scale; oy = S / 2 + ((o.z0 + o.z1) / 2) * scale;
      const c = face.getContext('2d');
      c.clearRect(0, 0, S, S);
      o.draw(c, mx, my, scale);
      lastX = NaN;
      return;
    }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < track.n; i++) {
      x0 = Math.min(x0, track.px[i]); x1 = Math.max(x1, track.px[i]); z0 = Math.min(z0, track.pz[i]); z1 = Math.max(z1, track.pz[i]);
    }
    const pad = S * 0.08;
    scale = (S - 2 * pad) / Math.max(x1 - x0, z1 - z0);
    ox = S / 2 + ((x0 + x1) / 2) * scale; oy = S / 2 + ((z0 + z1) / 2) * scale;
    const c = face.getContext('2d');
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i <= track.n; i += 2) { const j = i % track.n; c[i ? 'lineTo' : 'moveTo'](mx(track.px[j]), my(track.pz[j])); }
    c.closePath();
    c.strokeStyle = SHADOW; c.lineWidth = Math.max(3, S * 0.05); c.stroke();
    c.strokeStyle = LINE; c.lineWidth = Math.max(1.5, S * 0.026); c.stroke();
    // start/finish tick
    const tx = track.tx[0], tz = track.tz[0], r = S * 0.035;
    c.strokeStyle = '#ff4fa3'; c.lineWidth = Math.max(2, S * 0.03); c.lineCap = 'butt';
    c.beginPath(); c.moveTo(mx(track.px[0]) - tz * r * 1, my(track.pz[0]) - tx * r * 1); c.lineTo(mx(track.px[0]) + tz * r, my(track.pz[0]) + tx * r); c.stroke();
    lastX = NaN;
  }

  return {
    setTrack(t) { track = t; overview = null; draw(); },
    // open world: { x0, z0, x1, z1, draw(ctx, mx, my, scale) }
    setOverview(o) { overview = o; track = null; draw(); },
    resize: draw,
    update(car) {
      if (!S || (car.x === lastX && car.z === lastZ)) return;
      lastX = car.x; lastZ = car.z;
      ctx.clearRect(0, 0, S, S);
      ctx.drawImage(face, 0, 0);
      const r = Math.max(3, S * 0.045), x = mx(car.x), y = my(car.z);
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, 6.2832); ctx.fill();
      ctx.fillStyle = DOT; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    },
  };
}
