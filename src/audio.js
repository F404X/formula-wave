// Audio: procedural engine (AudioWorklet, ScriptProcessor fallback), skid noise, effect tones.
// Started on the first user gesture.
import { AUDIO } from './config.js';
import { EngineSynth, ENGINES } from './engineSynth.js';
import workletUrl from './engineWorklet.js?worker&url';

export function createAudio() {
  let ctx = null, master, skidGain, skidFilt, muted = false, paused = false, post = null, engineId = 'i4';
  const ENGINE_GAIN = 1.6; // engine bus vs effects (the synth output is loudness-normalized around -17 LUFS)

  async function initEngine() {
    const body = ctx.createBiquadFilter(); // chassis/cabin resonance: a bit of low-end weight
    body.type = 'lowshelf'; body.frequency.value = 180; body.gain.value = 2;
    const eg = ctx.createGain(); eg.gain.value = ENGINE_GAIN;
    body.connect(eg).connect(master);
    let node;
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      node = new AudioWorkletNode(ctx, 'engine', { numberOfInputs: 0, outputChannelCount: [1] });
      post = (m) => node.port.postMessage(m);
    } catch { // no AudioWorklet (insecure origin / old browser): same synth on the main thread
      const synth = new EngineSynth(ctx.sampleRate);
      node = ctx.createScriptProcessor(1024, 0, 1);
      node.onaudioprocess = (e) => synth.render(e.outputBuffer.getChannelData(0));
      post = (m) => (m.profile ? synth.setProfile(ENGINES[m.profile]) : synth.set(m.rpm, m.load, m.cut, m.vol));
    }
    node.connect(body);
    post({ profile: engineId });
  }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : AUDIO.MASTER; master.connect(ctx.destination);
    initEngine();
    // skid: looped noise through a bandpass
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    skidFilt = ctx.createBiquadFilter(); skidFilt.type = 'bandpass'; skidFilt.frequency.value = 1400; skidFilt.Q.value = 1.2;
    skidGain = ctx.createGain(); skidGain.gain.value = 0;
    noise.connect(skidFilt).connect(skidGain).connect(master); noise.start();
  }

  function tone(freq, dur, type = 'square', vol = 0.4, slide = 0) {
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
  }

  return {
    init,
    setEngine(id) { engineId = id; post?.({ profile: id }); },
    // dt = drivetrain state, running = engine audible, slip m/s, grass bool, speed m/s
    update(dt, running, slip, grass, speed) {
      if (!ctx) return;
      post?.({ rpm: dt.rpm, load: dt.load, cut: dt.cut, vol: running ? 1 : 0 });
      const t = ctx.currentTime;
      const sk = running ? Math.min(1, Math.max(0, (slip - 2.5) / 6)) * 0.35 + (grass && speed > 5 ? 0.12 : 0) : 0;
      skidFilt.frequency.setTargetAtTime(grass ? 500 : 1400, t, 0.05);
      skidGain.gain.setTargetAtTime(sk, t, 0.05);
    },
    beep(high) { tone(high ? 880 : 440, high ? 0.5 : 0.18, 'square', 0.25); },
    thump(power) { tone(110, 0.25, 'triangle', Math.min(0.8, 0.2 + power / 20), -60); },
    chime(good) { tone(good ? 660 : 220, 0.15, 'square', 0.2); setTimeout(() => tone(good ? 990 : 180, 0.25, 'square', 0.2), 120); },
    setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m || paused ? 0 : AUDIO.MASTER, ctx.currentTime, 0.02); },
    // fade out before suspending (an abrupt stop clicks), fade back in on resume
    pause(p) {
      if (!ctx || p === paused) return;
      paused = p;
      master.gain.setTargetAtTime(p || muted ? 0 : AUDIO.MASTER, ctx.currentTime, 0.015);
      if (p) setTimeout(() => paused && ctx.suspend(), 90); else ctx.resume();
    },
  };
}
