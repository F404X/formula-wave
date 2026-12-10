// AudioWorklet wrapper around EngineSynth (bundled by Vite via ?worker&url).
import { EngineSynth, ENGINES } from './engineSynth.js';

class EngineProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.s = new EngineSynth(sampleRate);
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.profile) this.s.setProfile(ENGINES[d.profile]);
      else this.s.set(d.rpm, d.load, d.cut, d.vol);
    };
  }
  process(inputs, outputs) {
    const ch = outputs[0];
    if (ch[0]) { this.s.render(ch[0]); for (let c = 1; c < ch.length; c++) ch[c].set(ch[0]); }
    return true;
  }
}
registerProcessor('engine', EngineProcessor);
