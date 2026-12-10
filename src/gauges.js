// Analog HUD gauges (speedometer + tachometer with gear) on 2D canvases at devicePixelRatio.
// Each dial caches its static face; a frame only blits the face + needle when the needle moved.
const START = 0.75 * Math.PI, SWEEP = 1.5 * Math.PI; // 270° dial, zero at bottom-left
const ACC = '#ffd400', RED = '#ff4d4d', FG = '#f1f1f1', DIM = '#9a9aa6';
const NUM = Array.from({ length: 1000 }, (_, i) => String(i)); // no per-frame number->string allocs
const FONT = 'ui-monospace, Consolas, Menlo, monospace';

function createDial(canvas, unit, textScale, textColor) {
  const ctx = canvas.getContext('2d');
  const face = document.createElement('canvas'), fc = face.getContext('2d');
  const g = { max: 1, red: Infinity, step: 1, minor: 1, div: 1, shown: 0, angle: -9, text: '', hot: false, S: 0, dpr: 1, font: '' };
  const ang = (v) => START + SWEEP * Math.min(1, Math.max(0, v / g.max));

  function drawFace() {
    const S = g.S, c = fc, cx = S / 2, r = S / 2 - 1.5;
    c.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
    c.clearRect(0, 0, S, S);
    c.fillStyle = 'rgba(14, 14, 18, 0.82)';
    c.beginPath(); c.arc(cx, cx, r, 0, 2 * Math.PI); c.fill();
    c.lineWidth = 2; c.strokeStyle = '#3a3a44'; c.stroke();
    c.lineWidth = 3; c.strokeStyle = ACC; // accent under the dial, like the panels' accent border
    c.beginPath(); c.arc(cx, cx, r - 1, 0.32 * Math.PI, 0.68 * Math.PI); c.stroke();
    if (g.red < g.max) {
      c.lineWidth = S * 0.05; c.strokeStyle = RED;
      c.beginPath(); c.arc(cx, cx, r - S * 0.06, ang(g.red), ang(g.max)); c.stroke();
    }
    c.font = `700 ${Math.round(S * 0.105)}px ${FONT}`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = 'butt';
    for (let i = 0, n = Math.round(g.max / g.minor); i <= n; i++) {
      const v = i * g.minor, major = Math.abs(v / g.step - Math.round(v / g.step)) < 1e-6;
      const a = ang(v), cs = Math.cos(a), sn = Math.sin(a), r1 = r - S * 0.03, r2 = r1 - S * (major ? 0.09 : 0.045);
      c.lineWidth = major ? Math.max(2, S * 0.024) : Math.max(1, S * 0.012);
      c.strokeStyle = v >= g.red ? RED : major ? FG : DIM;
      c.beginPath(); c.moveTo(cx + cs * r1, cx + sn * r1); c.lineTo(cx + cs * r2, cx + sn * r2); c.stroke();
      if (major) {
        const rl = r - S * 0.2;
        c.fillStyle = v >= g.red ? RED : FG;
        c.fillText(NUM[Math.round(v / g.div)], cx + cs * rl, cx + sn * rl);
      }
    }
    c.font = `700 ${Math.round(S * 0.065)}px ${FONT}`; c.fillStyle = DIM;
    c.fillText(unit, cx, cx + S * 0.12); // below the pivot: the top of the dial is full of scale numbers
    g.font = `900 ${Math.round(S * textScale)}px ${FONT}`;
    g.angle = -9; // force a needle redraw
  }

  new ResizeObserver(() => {
    const S = canvas.clientWidth;
    if (!S) return; // HUD hidden
    g.S = S; g.dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = face.width = face.height = Math.round(S * g.dpr);
    drawFace();
  }).observe(canvas);

  return {
    scale(max, step, minor, div, red) { Object.assign(g, { max, step, minor, div, red }); if (g.S) drawFace(); },
    set(value, text, hot, k) {
      g.shown += (value - g.shown) * k;
      const a = ang(g.shown);
      if (!g.S || (Math.abs(a - g.angle) < 0.004 && text === g.text && hot === g.hot)) return;
      g.angle = a; g.text = text; g.hot = hot;
      const S = g.S, cx = S / 2, cs = Math.cos(a), sn = Math.sin(a), r0 = -S * 0.08, r2 = S * 0.4;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(face, 0, 0);
      ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
      ctx.font = g.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = hot ? RED : textColor;
      ctx.fillText(text, cx, cx + S * 0.31);
      ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(cx + cs * r0, cx + sn * r0); ctx.lineTo(cx + cs * r2, cx + sn * r2);
      ctx.lineWidth = S * 0.06; ctx.strokeStyle = '#000'; ctx.stroke();
      ctx.lineWidth = S * 0.03; ctx.strokeStyle = ACC; ctx.stroke();
      const h = S * 0.06;
      ctx.fillStyle = '#000'; ctx.fillRect(cx - h, cx - h, 2 * h, 2 * h); // square "pixel" hub
      ctx.fillStyle = ACC; ctx.fillRect(cx - h / 2, cx - h / 2, h, h);
    },
  };
}

export function createGauges(spdCanvas, rpmCanvas) {
  const spd = createDial(spdCanvas, 'km/h', 0.16, FG);
  const rpm = createDial(rpmCanvas, 'x1000', 0.27, ACC);
  let last = 0, redline = 1;
  return {
    setCar(vmaxKmh, eng) {
      const sStep = vmaxKmh > 280 ? 100 : 50;
      spd.scale(Math.ceil((vmaxKmh * 1.08) / 50) * 50, sStep, sStep / 5, 1, Infinity);
      const rStep = eng.limiter > 10000 ? 2000 : 1000;
      rpm.scale(Math.ceil(eng.limiter / rStep) * rStep, rStep, rStep / 4, 1000, eng.redline);
      redline = eng.redline;
    },
    update(kmh, rpmNow, gear, now) {
      const k = 1 - Math.exp(-Math.min(0.1, (now - last) / 1000) * 22); // needle smoothing
      last = now;
      const v = Math.min(999, Math.round(kmh));
      spd.set(kmh, NUM[v], false, k);
      rpm.set(rpmNow, gear === 'R' ? 'R' : NUM[gear], rpmNow >= redline * 0.97, k); // gear turns red = shift light
    },
  };
}
