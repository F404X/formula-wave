// All tuning constants live here. Units: meters, seconds, radians unless noted.

export const PHYS = {
  STEP: 1 / 120,            // fixed physics step
  WHEELBASE: 3.6,
  MAX_STEER: 0.38,          // front wheel angle at low speed
  STEER_SPEED_FALLOFF: 0.02,// steer limit = MAX_STEER / (1 + v * falloff)
  STEER_RATE: 7,            // how fast steering follows input (1/s)
  YAW_RESPONSE: 12,          // yaw-rate response (1/s) for a 750 kg car
  LAT_GRIP_DECAY: 12,       // lateral velocity decay (1/s) at full grip
  LAT_REDIRECT: 0.85,       // share of removed lateral speed turned into forward speed
  UNDERSTEER_SCRUB: 0.5,    // speed lost when asking more yaw than grip allows
  REVERSE_MAX: 12,
  REVERSE_ACCEL: 8,
  ROLL_DRAG: 0.4,           // constant m/s²
  AERO_DRAG: 0.00015,       // * v² m/s²
  ENGINE_BRAKE: 1.5,        // m/s² when coasting
  HANDBRAKE_DECEL: 6,
  HANDBRAKE_GRIP: 0.3,      // lateral grip multiplier with handbrake
  HANDBRAKE_YAW: 1.6,       // extra yaw authority with handbrake
  GRASS_GRIP: 0.5,
  GRASS_VMAX: 0.42,         // fraction of top speed reachable on grass
  GRASS_DRAG: 1.4,          // extra decel = v * GRASS_DRAG
  BARRIER_RESTITUTION: 0.35,
  BARRIER_FRICTION: 0.6,    // tangential speed lost per unit of impact speed
  CAR_HALF_WIDTH: 1.0,
};

export const CAMERA = {
  FOV: 40,
  PITCH_DEG: 22,            // elevation of the camera seen from the car
  DIST_MIN: 22,             // camera-to-car distance at rest
  DIST_MAX: 30,             // distance at top speed
  CAR_DROP: 0.5,            // car drawn this fraction of the half-screen below center (more road ahead)
  YAW_LERP: 3.2,            // 1/s
  DIST_LERP: 1.5,           // 1/s
  NEAR: 1,
  FAR: 900,
};

export const TRACK = {
  HALF_WIDTH: 7,
  KERB_WIDTH: 1.4,
  BARRIER_DIST: 16,         // barrier offset from centerline
  BARRIER_HEIGHT: 1.1,
  SAMPLE_SPACING: 2,
  SEARCH_WINDOW: 24,        // samples searched around last index
  MAX_PROGRESS_STEP: 12,    // samples per physics step; bigger jumps don't count checkpoints
  KERB_CURVATURE: 1 / 260,  // kerbs where |curvature| exceeds this
  CHECKPOINTS: 12,
  GRID_OFFSET: 4,           // grid slot, samples after the line
};

export const RENDER = {
  QUALITY: { low: 0.25, medium: 0.33, high: 0.42, ultra: 0.62 }, // internal resolution vs CSS size
  AA_BOOST: 1.3,            // Ultra + antialiasing: internal resolution multiplier (image is smoothed, not pixelated)
  MIN_SCALE: 0.17,
  FPS_DROP: 50,             // below this for a while -> lower resolution
  FPS_RAISE: 58,
  FOG_NEAR: 220,
  FOG_FAR: 700,
  SKY: 0x9fc4d8,
  MAX_DT: 0.1,
};

export const PARTICLES = {
  DESKTOP: { cube: 1100, oct: 300, ico: 300, heart: 300 },
  MOBILE: { cube: 420, oct: 120, ico: 120, heart: 120 },
  TRAIL_SCALE: 1.5,         // trail particle size on track (garage uses 1)
};

export const AUDIO = {
  MASTER: 0.35, // engine parameters live in engineSynth.js (ENGINES) and drivetrain.js (GEARBOXES)
};

export const STORAGE_PREFIX = 'pxf1.';
