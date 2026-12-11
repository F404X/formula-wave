// Headless lap simulation: runs the dev autopilot with every car and prints lap times.
// usage: node scripts/simlap.mjs [laps]
import { TRACKS } from '../src/tracks.js';
import { buildTrack } from '../src/track.js';
import { CARS } from '../src/cars.js';
import { PHYS, TRACK } from '../src/config.js';
import { createCarState, placeOnTrack, stepCar } from '../src/physics.js';
import { createTimer, fmtTime } from '../src/timing.js';
import { createAutopilot } from '../src/autopilot.js';

const laps = +process.argv[2] || 2;
for (const def of TRACKS.filter((d) => !d.endless)) {
  const track = buildTrack(def);
  console.log(`${def.id} ${track.length.toFixed(0)} m`);
  for (const car of CARS) {
    const c = createCarState();
    placeOnTrack(c, track, TRACK.GRID_OFFSET);
    const timer = createTimer(track);
    timer.running = true;
    const drive = createAutopilot(track, car.stats);
    const input = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    const res = []; let hits = 0, grass = 0, maxV = 0;
    for (let t = 0; t < 400 && res.length < laps; t += PHYS.STEP) {
      drive(c, input);
      stepCar(c, car.stats, input, track, PHYS.STEP);
      if (c.hit) hits++;
      if (c.onGrass) grass++;
      maxV = Math.max(maxV, c.speed);
      timer.update(PHYS.STEP, c.prevIdx, c.idx, c.jumped);
      for (const e of timer.events) if (e.type === 'lap') res.push(`${fmtTime(e.time)}${e.valid ? '' : '(inv)'} [${e.sectors.map((s) => s.toFixed(2)).join(' ')}]`);
      timer.events.length = 0;
    }
    console.log(`  ${car.name.padEnd(13)} ${res.join('  ') || 'DNF'}  hits=${hits} grassSteps=${grass} vmax=${(maxV * 3.6).toFixed(0)}km/h`);
  }
}
