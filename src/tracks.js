// Track definitions. Add a new object to TRACKS to add a track.
// points: closed Catmull-Rom control points [x, z] in meters (before `scale`), driven in order.
// Index 0 sits on the start/finish line, the car leaves it towards points[1].
// stands: grandstands as [fromFraction, toFraction, side(+1 right / -1 left)] of the lap.
// scenery: optional look for scene.js ({ trees, treeKinds, grass, crowd, ground }).
// decor: optional key into trackDecor.js (track-specific props).

// Turtle layout: [len] = straight, [radius, deg] = arc (+deg right, -deg left). Starts on the
// line heading +x; total turn must be ±360. The straights are then stretched/shrunk (weighted by
// length², [len, 'fit'] = preferred x25) so the loop closes exactly; arcs keep their shape.
function path(cmds) {
  cmds = cmds.map((c) => [...c]);
  const run = () => {
    let x = 0, z = 0, h = 0, s = 0;
    const pts = [[0, 0]], straights = [];
    for (const c of cmds) {
      const R = c[0], a = typeof c[1] === 'number' ? (c[1] * Math.PI) / 180 : 0;
      if (!a) straights.push([c, h]);
      const len = a ? R * Math.abs(a) : R;
      const steps = Math.max(1, Math.ceil(a ? Math.abs(a) / 0.3 : len / 120));
      for (let i = 0; i < steps; i++) {
        const dh = a / steps, ch = a ? 2 * R * Math.sin(Math.abs(dh) / 2) : len / steps;
        x += Math.cos(h + dh / 2) * ch; z += Math.sin(h + dh / 2) * ch; h += dh; s += len / steps;
        pts.push([x, z]);
      }
    }
    return { pts, x, z, h, straights };
  };
  let r = run();
  if (Math.abs(Math.abs(r.h) - 2 * Math.PI) > 0.01) throw new Error(`track turns ${((r.h * 180) / Math.PI).toFixed(1)} deg, needs ±360`);
  // weighted min-norm closure: delta_i = w_i * (u_i . lambda), sum delta_i u_i = -gap
  let a = 0, b = 0, d = 0;
  const W = r.straights.map(([c, h]) => { const w = c[0] * c[0] * (c[1] === 'fit' ? 25 : 1); a += w * Math.cos(h) ** 2; b += w * Math.cos(h) * Math.sin(h); d += w * Math.sin(h) ** 2; return w; });
  const det = a * d - b * b, lx = (-r.x * d + r.z * b) / det, lz = (r.x * b - r.z * a) / det;
  const orig = r.straights.map(([c]) => c[0]);
  r.straights.forEach(([c, h], i) => { c[0] += W[i] * (Math.cos(h) * lx + Math.sin(h) * lz); });
  const stretch = r.straights.map(([c], i) => c[0] / orig[i]), gap = [Math.round(r.x), Math.round(r.z)];
  r = run();
  const out = r.pts.slice(0, -1); // last == start
  out.stretch = [Math.min(...stretch), Math.max(...stretch)]; // dev info for trackcheck
  out.gap = gap;
  out.minStraight = Math.min(...r.straights.map(([c]) => c[0]));
  return out;
}

export const TRACKS = [
  {
    id: 'eifel',
    name: { pt: 'Eifelring GP', en: 'Eifelring GP' },
    scale: 1.12,
    points: [
      [0, 0], [260, 0], [520, 0], [700, 0],            // start/finish straight
      [742, 6], [764, 32], [770, 66],                   // tight S: right...
      [780, 98], [810, 114], [860, 120],                // ...then left
      [990, 124], [1120, 160], [1230, 260], [1278, 410],// fast right sweeper
      [1282, 590], [1322, 760], [1306, 900],            // downhill kink
      [1298, 950], [1282, 982], [1255, 990], [1236, 968], [1232, 930], // hairpin
      [1214, 860], [1150, 800], [1100, 700], [1124, 580], [1066, 470],  // fast esses
      [985, 418], [860, 432],                           // left onto back straight
      [640, 470], [420, 480],                           // back straight
      [345, 482], [318, 455], [280, 450], [256, 478], [222, 484], // chicane
      [100, 470], [30, 466], [-25, 448], [-52, 410],    // arena
      [-40, 370], [-5, 345], [-8, 300], [-55, 280],
      [-100, 250], [-125, 200], [-130, 140],
      [-112, 62], [-70, 14],                            // final corner
    ],
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.0, 0.035, -1], [0.38, 0.42, -1], [0.82, 0.9, 1]],
  },
  // ---------- inspired by real GP circuits (fictional names) ----------
  {
    id: 'parco', // royal-park temple of speed: long straights, chicanes, big sweeper, parabolic last turn
    name: { pt: 'Autodromo del Parco', en: 'Autodromo del Parco' },
    scale: 1.25,
    points: path([
      [600],
      [22, 60], [22], [22, -60],                 // first chicane
      [150], [250, 90],                          // big right sweeper
      [100], [25, -50], [22], [25, 50],          // second chicane
      [250], [70, 45], [150], [55, 65],          // two rights
      [550], [80, -25], [30], [45, 60], [30], [90, -35], // fast left-right-left
      [900], [110, 90], [200, 70],               // parabolic right
      [560],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.13, 0.16, 1], [0.86, 0.93, -1]],
    scenery: { trees: 1.4, treeKinds: ['round', 'pine'] },
  },
  {
    id: 'ilha', // semi-street island circuit: walls, chicanes, hairpin, long straight
    name: { pt: 'Circuito da Ilha', en: 'Island Circuit' },
    scale: 1.07,
    points: path([
      [250],
      [60, -40], [30], [30, 110], [40], [30, 110], // left kink into the long right hairpin
      [150], [40, -45], [25], [40, 45],
      [400], [400, 5], [200],
      [30, 60], [30], [30, -60],
      [350], [30, -55], [30], [30, 55],
      [500], [25, 175],                          // hairpin
      [920], [1500, 5], [200],                   // long curved straight
      [30, 60], [25], [30, -65],                 // final chicane by the wall
      [150],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.61, 0.64, -1], [0.93, 0.96, 1]],
    scenery: { trees: 0.8, treeKinds: ['round', 'bush'] },
  },
  {
    id: 'ise', // flowing technical circuit; its figure-8 is unfolded (hairpin mirrored, no crossover)
    name: { pt: 'Ise Raceway', en: 'Ise Raceway' },
    scale: 1.3,
    points: path([
      [350, 'fit'], [80, 60], [40], [40, 100],   // first two rights
      [80], [70, -45], [20], [70, 60], [20], [70, -55], [20], [70, 50], // esses
      [100, -60],                                // long left
      [250], [70, 45], [80], [35, 80],           // two rights
      [150], [22, -165],                         // hairpin
      [150], [220, 45],                          // long right
      [300], [90, 70], [40], [110, 80],          // double-apex curve (mirrored)
      [900, 'fit'], [130, 70],                   // fast curve (mirrored)
      [200], [22, 80], [22], [22, -80],          // chicane
      [80], [100, 25],
      [150],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.12, 0.15, -1], [0.38, 0.41, 1], [0.91, 0.94, 1]],
    scenery: { trees: 1, treeKinds: ['round', 'pine', 'bush'] },
  },
  {
    id: 'ardennen', // long classic high-speed forest circuit
    name: { pt: 'Ardennenring', en: 'Ardennenring' },
    scale: 0.94,
    points: path([
      [600], [22, 165],                          // hairpin
      [300], [60, -50], [30], [70, 40], [30], [120, -45], // valley compression
      [300], [1200, -50], [200],                 // long uphill straight
      [45, 65], [30], [45, -55],                 // chicane
      [200], [60, 60],
      [300], [25, 150],                          // hairpin
      [150], [80, -60],
      [400], [110, -100],                        // double left
      [150], [40, 50], [30], [40, -50],
      [150], [70, 130],
      [900], [600, 50], [600], [600, 30],        // flat-out sweepers
      [200], [30, -50], [25], [30, 80],          // last chicane
      [150],
    ]),
    stands: [[0.0, 0.05, 1], [0.96, 1.0, 1], [0.08, 0.1, -1], [0.45, 0.47, -1], [0.96, 0.99, -1]],
    scenery: { trees: 2, treeKinds: ['pine', 'round'] },
  },
  {
    id: 'lagos', // anti-clockwise, twisty infield between two lakes
    name: { pt: 'Autódromo dos Lagos', en: 'Autódromo dos Lagos' },
    scale: 1.2,
    points: path([
      [250], [25, -80], [25], [35, 55], [60], [120, -75], // left-right S, long left
      [450], [60, -60], [60], [70, -60],         // double left downhill
      [200], [80, 40], [30], [60, 30],           // horseshoe
      [100], [60, 50], [100], [30, -110],
      [80], [22, 160], [100], [60, -80],
      [120], [45, -90],
      [300, -90], [500], [400, -50],             // long climbing left to the line
      [150],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.03, 0.06, 1], [0.5, 0.52, -1]],
    scenery: { trees: 1, treeKinds: ['round', 'bush'] },
  },
  // ---------- original tracks ----------
  {
    id: 'sakura', // mountain pass in a narrow valley: switchback ladder, cherry trees, shrines
    name: { pt: 'Sakura Tōge', en: 'Sakura Tōge' },
    scale: 1,
    points: path([
      [250], [120, 25], [30], [120, -25], [100],
      [60, 90], [100], [30, 90],                 // into the switchbacks
      [200], [25, -180], [200], [25, 180], [200], [25, -180],
      [150], [40, 90],
      [150], [120, 45], [150], [150, -30], [100], [50, 75], // fast descent
      [150], [70, 60], [400], [80, -30], [200], [40, 90], [400], [60, 60],
      [150],
    ]),
    stands: [[0.0, 0.04, 1], [0.97, 1.0, 1]],
    scenery: { trees: 1.3, treeKinds: ['sakura', 'pine', 'sakura'], grass: '#5d9a45', crowd: 0.5, buildings: false },
    decor: 'sakura',
  },
  {
    id: 'mirage', // anti-clockwise desert: long straights and a tight canyon squiggle
    name: { pt: 'Cânion Miragem', en: 'Mirage Canyon' },
    scale: 1.25,
    points: path([
      [960], [30, -120], [250], [80, -60],
      [250], [30, -50], [25], [30, 50], [250, 30], [300], [250, -30], [100],
      [45, -70], [25], [45, 140], [25], [45, -140], [25], [45, 70], // canyon
      [150], [60, -90],
      [150], [100, -60], [300], [150, -30],
      [200],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.27, 0.29, 1]],
    scenery: { trees: 0.15, treeKinds: ['bush'], grass: '#c9a86a', ground: '#d2b27a', crowd: 0.6 },
    decor: 'desert',
  },
  {
    id: 'bay', // clockwise coastal road: harbor turn, seaside sweepers
    name: { pt: 'Baía Esmeralda', en: 'Emerald Bay' },
    scale: 1,
    points: path([
      [600], [40, 90], [150], [60, -60], [100], [25, 150], // harbor hairpin
      [300], [350, -25], [200], [350, 25], [300], [300, 20], [200], // along the sea
      [45, 70], [200], [50, -80], [100], [50, 80], [100], [80, 90],
      [600],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.27, 0.3, -1]],
    scenery: { trees: 0.9, treeKinds: ['palm', 'palm', 'round', 'bush'], crowd: 1, clipSouth: 45 },
    decor: 'coast',
  },
  {
    id: 'pinewood', // anti-clockwise flowing forest circuit, rhythm of fast sweepers
    name: { pt: 'Bosque dos Pinheiros', en: 'Pinewood Park' },
    scale: 1.6,
    points: path([
      [250], [60, -90], [150], [200, 35], [100], [90, -75],
      [200], [140, -60], [100], [70, 50], [70, -80],
      [250, 'fit'], [130, -50], [150], [50, 90], [100], [40, -120],
      [200], [150, -60],
      [300],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.74, 0.76, 1]],
    scenery: { trees: 2.2, treeKinds: ['pine'], grass: '#3f8a35' },
  },
  {
    id: 'airfield', // old airfield: runway blast, hairpin, perimeter taxiways
    name: { pt: 'Aeródromo Velho', en: 'Old Airfield' },
    scale: 1,
    points: path([
      [1300], [30, 180],                   // runway and turnaround
      [500], [30, -90],
      [565], [40, 90],
      [300], [300, 20], [100], [300, -20], [300], [40, 90],
      [250], [25, -50], [25], [25, 50], [250], [40, 90],
      [200],
    ]),
    stands: [[0.0, 0.05, 1], [0.95, 1.0, 1], [0.29, 0.31, -1]],
    scenery: { trees: 0.4, treeKinds: ['round', 'bush'], grass: '#8aa64a' },
    decor: 'airfield',
  },
  // ---------- short & fast sprint tracks (1.5-2.6 km, `short: true` relaxes the trackcheck length window) ----------
  {
    id: 'sakuramini', // small Japanese touge: one switchback ladder up a valley, torii, cherry trees
    name: { pt: 'Sakura Mini-Tōge', en: 'Sakura Mini Tōge' },
    short: true,
    scale: 1,
    points: path([
      [130], [45, -90], [130], [25, 180], [130], [25, -180], [130], [45, -90],
      [220], [60, -90], [200], [60, -90], [130],
    ]),
    stands: [[0.0, 0.05, 1], [0.96, 1.0, 1]],
    scenery: { trees: 1.4, treeKinds: ['sakura', 'pine', 'sakura'], grass: '#5d9a45', crowd: 0.4, buildings: false },
    decor: 'sakura',
  },
  {
    id: 'relampago', // fast tri-oval style: flat-out sweepers and two quick chicanes
    name: { pt: 'Circuito Relâmpago', en: 'Lightning Circuit' },
    short: true,
    scale: 1,
    points: path([
      [210], [160, -90], [60], [40, 45], [25], [40, -45], [60], [160, -90],
      [420], [160, -90], [60], [100, -40], [60], [100, 40], [60], [160, -90], [210],
    ]),
    stands: [[0.0, 0.06, 1], [0.96, 1.0, 1], [0.3, 0.34, -1], [0.7, 0.74, 1]],
    scenery: { trees: 0.8, grass: '#58a040', crowd: 1.3 },
  },
  {
    id: 'dunas', // desert sprint: long drag, quick esses through the dunes
    name: { pt: 'Sprint das Dunas', en: 'Dune Sprint' },
    short: true,
    scale: 1,
    points: path([
      [350], [55, -180],
      [100], [90, 30], [30], [90, -30], [100], [90, -30], [30], [90, 30], [100],
      [55, -180], [350],
    ]),
    stands: [[0.0, 0.06, 1], [0.95, 1.0, 1]],
    scenery: { trees: 0.15, treeKinds: ['bush'], grass: '#c9a86a', ground: '#d2b27a', crowd: 0.6 },
    decor: 'desert',
  },
  {
    id: 'neonpark', // compact city-park loop: wide corners, a quick S, big crowd
    name: { pt: 'Parque Neon', en: 'Neon Park' },
    short: true,
    scale: 1,
    points: path([
      [160], [75, 90], [130], [45, -55], [40], [45, 55], [130], [75, 90],
      [320], [75, 90], [130], [45, 55], [40], [45, -55], [130], [75, 90], [160],
    ]),
    stands: [[0.0, 0.07, 1], [0.95, 1.0, 1], [0.4, 0.45, -1]],
    scenery: { trees: 0.7, treeKinds: ['round', 'poplar'], grass: '#4f9a40', crowd: 1.6 },
  },
  // ---------- drift tracks (drift mode only): wide flowing corners, chains for transitions, vaporwave dusk ----------
  // drift: true -> listed under the Drift mode; tod: forced time-of-day look; trackcheck uses a 1.2-3.6 km window.
  {
    id: 'hanami', // Japanese touge: cherry trees, torii, lanterns, falling petals, hairpin and flowing esses
    name: { pt: 'Hanami Tōge', en: 'Hanami Tōge' },
    drift: true,
    scale: 1,
    points: path([
      [180], [40, 30], [30], [40, -30], [100], [50, -90], [130], [28, -180], [90], [28, 180], [80], [50, -90],
      [150], [55, 45], [30], [55, -45], [100], [45, -90], [145], [60, -90], [100],
    ]),
    stands: [[0.0, 0.04, 1]],
    scenery: { trees: 1.8, treeKinds: ['sakura', 'sakura', 'pine', 'sakura'], grass: '#6b8f4a', crowd: 0.3, buildings: false },
    decor: 'sakura',
    tod: 'sunset',
  },
  {
    id: 'docks', // harbor container terminal: long sweepers between stacks, a quick S by the quay
    name: { pt: 'Docas Neon', en: 'Neon Docks' },
    drift: true,
    scale: 1,
    points: path([
      [170], [60, -40], [40], [60, 40], [60], [45, -90], [80], [60, 50], [30], [60, -50], [80], [40, -90],
      [302], [50, -60], [30], [50, 60], [100], [50, -90], [239], [45, -90], [100],
    ]),
    stands: [[0.0, 0.04, 1]],
    scenery: { trees: 0.15, treeKinds: ['palm'], grass: '#4a4f5c', ground: '#3c4150', crowd: 0.4, buildings: false },
    decor: 'docks',
    tod: 'vapor',
  },
  {
    id: 'skidpad', // neon parking lot: compact loops, a big donut corner and a quick flick
    name: { pt: 'Estacionamento Neon', en: 'Neon Skidpad' },
    drift: true,
    scale: 1.3,
    points: path([
      [144], [40, -90], [80], [40, -90], [60], [30, -60], [20], [30, 120], [20], [30, -60], [60], [40, -90], [80], [40, -90], [100],
    ]),
    stands: [[0.0, 0.05, 1]],
    scenery: { trees: 0.2, treeKinds: ['poplar'], grass: '#3a3d48', ground: '#2c2f3a', crowd: 0.8, buildings: false },
    decor: 'neonlot',
    tod: 'vapor',
  },
  {
    id: 'serpentine', // alpine serpentine: switchback ladder, then a fast S down the valley
    name: { pt: 'Serpentina Alpina', en: 'Alpine Serpentine' },
    drift: true,
    scale: 1,
    points: path([
      [250], [30, -180], [150], [30, 180], [150], [30, -180], [437], [60, -90], [17], [60, -90], [50], [50, 40], [30], [50, -40], [50],
    ]),
    stands: [[0.0, 0.04, 1]],
    scenery: { trees: 1.6, treeKinds: ['pine', 'pine', 'bush'], grass: '#4d7f45', crowd: 0.3, buildings: false },
    decor: 'alpine',
    tod: 'sunset',
  },
  {
    id: 'refinery', // desert industrial: refinery tanks and pipes, long drag into linked corners
    name: { pt: 'Refinaria do Deserto', en: 'Desert Refinery' },
    drift: true,
    scale: 1,
    points: path([
      [150], [80, -90], [100], [50, 70], [30], [50, -70], [150], [60, -90], [304], [40, -90], [80], [45, 90], [50], [45, -90],
      [214], [70, -90], [150],
    ]),
    stands: [[0.0, 0.04, 1]],
    scenery: { trees: 0.15, treeKinds: ['bush'], grass: '#c9a86a', ground: '#d2b27a', crowd: 0.4, buildings: false },
    decor: 'refinery',
    tod: 'vapor',
  },
  // ---------- endless free-roam maps: no laps / timing / records, road generated as you drive (endless.js) ----------
  { id: 'forest', endless: true, kind: 'forest', name: { pt: 'Floresta Serena', en: 'Serene Forest' } },
  { id: 'city', endless: true, kind: 'city', name: { pt: 'Cidade Noturna', en: 'Night City' } },
];
