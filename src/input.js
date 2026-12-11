// Keyboard, touch buttons, tilt (devicemotion) and gamepad merged into one input state.
export function createInput({ onRestart, onPause, touchRoot }) {
  const keys = new Set();
  const touch = { left: false, right: false, gas: false, brake: false, hb: false };
  const pointers = new Map(); // pointerId -> ctl
  let tilt = 0, gyroOn = false, gyroInvert = false;
  const state = { steer: 0, throttle: 0, brake: 0, handbrake: false };
  const padPrev = [false, false], NO_PADS = [];
  let padCount = 0;
  window.addEventListener('gamepadconnected', () => padCount++);
  window.addEventListener('gamepaddisconnected', () => (padCount = Math.max(0, padCount - 1)));

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hb',
  };
  window.addEventListener('keydown', (e) => {
    if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'KeyR') onRestart();
    if (e.code === 'Escape' || e.code === 'KeyP') onPause();
  });
  window.addEventListener('keyup', (e) => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });
  window.addEventListener('blur', () => { keys.clear(); pointers.clear(); syncTouch(); releaseStick(); });

  function syncTouch() {
    touch.left = touch.right = touch.gas = touch.brake = touch.hb = false;
    for (const c of pointers.values()) if (c) touch[c] = true;
    touchRoot.querySelectorAll('[data-ctl]').forEach((b) => b.classList.toggle('on', touch[b.dataset.ctl]));
  }
  const ctlAt = (x, y) => document.elementFromPoint(x, y)?.closest('[data-ctl]')?.dataset.ctl || null;

  // Virtual joystick: the finger that lands on it owns it until released (even if it slides off);
  // only the horizontal offset from the base center steers.
  const stickEl = touchRoot.querySelector('[data-ctl=stick]'), knob = stickEl?.firstElementChild;
  let stickId = null, stickCx = 0, stickTravel = 1, stick = 0;
  function moveStick(x) {
    const dx = Math.max(-stickTravel, Math.min(stickTravel, x - stickCx)), a = Math.abs(dx) / stickTravel;
    stick = a < 0.08 ? 0 : Math.sign(dx) * ((a - 0.08) / 0.92) ** 1.5; // deadzone + expo: fine control near center
    knob.style.transform = `translateX(${dx.toFixed(1)}px)`;
  }
  function releaseStick() { stickId = null; stick = 0; if (knob) knob.style.transform = ''; stickEl?.classList.remove('on'); }

  touchRoot.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const c = ctlAt(e.clientX, e.clientY);
    if (c === 'stick') {
      if (stickId !== null) return; // a second finger on the stick is ignored
      const b = stickEl.getBoundingClientRect(); // measured once per touch, not per move
      stickId = e.pointerId; stickCx = b.left + b.width / 2; stickTravel = b.width * 0.3;
      stickEl.classList.add('on'); moveStick(e.clientX);
      return;
    }
    pointers.set(e.pointerId, c); syncTouch();
  });
  touchRoot.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) { moveStick(e.clientX); return; }
    if (!pointers.has(e.pointerId)) return;
    const c = ctlAt(e.clientX, e.clientY); // allow sliding a thumb between buttons
    if (c !== pointers.get(e.pointerId)) { pointers.set(e.pointerId, c); syncTouch(); }
  });
  const up = (e) => { if (e.pointerId === stickId) releaseStick(); else { pointers.delete(e.pointerId); syncTouch(); } };
  touchRoot.addEventListener('pointerup', up);
  touchRoot.addEventListener('pointercancel', up);
  touchRoot.addEventListener('lostpointercapture', up);

  // Tilt steering. Roll angle (deg) from gravity: independent of how far the phone is pitched,
  // time-based smoothing (sensor rate varies by device), dead zone + progressive curve.
  const TILT = { range: 24, dead: 2.5, curve: 1.35, tau: 0.045 };
  let roll = 0, center = 0, lastEvent = 0;
  function feed(ax, ay, az) {
    const ang = ((screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
    const right = ang === 90 ? -ay : ang === 270 ? ay : ang === 180 ? -ax : ax;
    const up = ang === 90 || ang === 270 ? ax : ay;
    const r = (Math.atan2(-right, Math.hypot(up, az || 0)) * 180) / Math.PI;
    const now = performance.now(), dt = lastEvent ? Math.min(0.1, (now - lastEvent) / 1000) : 1;
    roll += (r - roll) * (1 - Math.exp(-dt / TILT.tau));
    lastEvent = now;
    let a = roll - center;
    if (gyroInvert) a = -a;
    const m = (Math.abs(a) - TILT.dead) / (TILT.range - TILT.dead);
    tilt = m <= 0 ? 0 : Math.sign(a) * Math.min(1, m) ** TILT.curve;
  }
  function onMotion(e) {
    const a = e.accelerationIncludingGravity;
    if (a && a.x != null) feed(a.x, a.y, a.z);
  }
  // fallback when only orientation is available: rebuild gravity from beta/gamma
  function onOrient(e) {
    if (e.beta == null || performance.now() - lastEvent < 200 && motionSeen) return;
    const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
    feed(-9.81 * Math.cos(b) * Math.sin(g), 9.81 * Math.sin(b), 9.81 * Math.cos(b) * Math.cos(g));
  }
  let motionSeen = false;
  const markMotion = () => { motionSeen = true; };

  return {
    state,
    // returns 'ok' | 'insecure' | 'unsupported' | 'denied' | 'nodata'. Must be called from a tap/click.
    async enableGyro(on, invert) {
      gyroInvert = invert;
      if (!on) {
        window.removeEventListener('devicemotion', onMotion);
        window.removeEventListener('devicemotion', markMotion);
        window.removeEventListener('deviceorientation', onOrient);
        gyroOn = false; tilt = 0;
        return 'ok';
      }
      if (gyroOn) return 'ok';
      if (!window.isSecureContext) return 'insecure';
      const DM = window.DeviceMotionEvent, DO = window.DeviceOrientationEvent;
      if (!DM && !DO) return 'unsupported';
      // iOS: both permission prompts must start synchronously inside the user gesture
      const asks = [DM, DO].filter((E) => E && typeof E.requestPermission === 'function').map((E) => E.requestPermission().catch(() => 'denied'));
      if (asks.length && !(await Promise.all(asks)).includes('granted')) return 'denied';
      window.addEventListener('devicemotion', onMotion);
      window.addEventListener('devicemotion', markMotion, { once: true });
      window.addEventListener('deviceorientation', onOrient);
      gyroOn = true;
      const t0 = performance.now();
      while (!lastEvent || lastEvent < t0) {
        if (performance.now() - t0 > 1500) { await this.enableGyro(false, invert); return 'nodata'; }
        await new Promise((r) => setTimeout(r, 100));
      }
      center = roll;
      return 'ok';
    },
    calibrate() { if (gyroOn) { center = roll; tilt = 0; } },
    setTiltRange(deg) { TILT.range = deg; }, // degrees of roll for full lock
    // poll once per frame
    update() {
      let steer = (keys.has('right') || touch.right ? 1 : 0) - (keys.has('left') || touch.left ? 1 : 0);
      let thr = keys.has('gas') || touch.gas ? 1 : 0;
      let brk = keys.has('brake') || touch.brake ? 1 : 0;
      let hb = keys.has('hb') || touch.hb;
      if (steer === 0) steer = stick;
      if (gyroOn && steer === 0) steer = tilt;
      const pads = padCount > 0 ? navigator.getGamepads() : NO_PADS; // avoid a per-frame array when no pad
      for (const p of pads) {
        if (!p) continue;
        const ax = p.axes[0] || 0;
        if (Math.abs(ax) > 0.12 && steer === 0) steer = ax;
        const b = (i) => p.buttons[i] ? p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0) : 0;
        thr = Math.max(thr, b(7), b(0));
        brk = Math.max(brk, b(6), b(1));
        hb = hb || b(2) > 0.5;
        if (b(9) > 0.5 && !padPrev[0]) onPause();
        if (b(3) > 0.5 && !padPrev[1]) onRestart();
        padPrev[0] = b(9) > 0.5; padPrev[1] = b(3) > 0.5;
        break;
      }
      state.steer = steer; state.throttle = thr; state.brake = brk; state.handbrake = hb;
      return state;
    },
    reset() { keys.clear(); pointers.clear(); syncTouch(); releaseStick(); },
  };
}
