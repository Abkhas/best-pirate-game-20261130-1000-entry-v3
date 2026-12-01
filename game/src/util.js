// Small, dependency-free helpers shared by every module: angles, seeded noise, easing,
// and the number formatting the HUD uses so a value reads the same everywhere.

export const TAU = Math.PI * 2;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function approach(value, target, step) {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

/** Shortest signed difference from angle a to angle b, in radians (-PI..PI]. */
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function dist(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}

export function bearingTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

/** Unit vector for a compass heading, where 0 points north (+z) and PI/2 east (+x). */
export function headingVec(h) {
  return { x: Math.sin(h), z: Math.cos(h) };
}

/** Deterministic 32-bit PRNG: the whole sea and every screenshot can be replayed. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth, repeatable noise from two integers, used for swell and island ridges. */
export function hashNoise(x, y = 0) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function sway(time, seed = 0) {
  return Math.sin(time * 0.7 + seed) * 0.5 + Math.sin(time * 1.31 + seed * 2.7) * 0.28;
}

export function round1(v) {
  return Math.round(v * 10) / 10;
}

export function round2(v) {
  return Math.round(v * 100) / 100;
}

export function pct(v) {
  return `${Math.round(v * 100)}%`;
}

export function compass(radians) {
  const names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const turn = ((radians % TAU) + TAU) % TAU;
  return names[Math.round(turn / (TAU / 16)) % 16];
}

export function knots(v) {
  return `${v.toFixed(1)} kn`;
}

export function money(v) {
  return `${Math.round(v)}g`;
}
