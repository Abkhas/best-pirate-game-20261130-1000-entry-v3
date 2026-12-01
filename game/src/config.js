// The one source of truth for EMBERCHART's numbers. The HUD never invents a figure: every
// label it draws comes from a function here that the simulation also calls when it shoots,
// reloads, sails or trades. Tunables are in this file so the consequences stay visible.

export const HULL_MAX = 100;
export const SAIL_MAX = 100;
export const CREW_START = 24;
export const CREW_MAX = 30;
export const DIAL_TOTAL = 6;
export const HULL_SPEED = 9.6;
export const NEUTRAL_WIND = 10;

// ---- ammunition -------------------------------------------------------------------------
// hull / sail / crew are points of damage a hit inflicts before multipliers.
// spread is the base cone in degrees; range is the water range in world units.
export const AMMO = {
  round: { key: 'round', label: 'ROUND', short: 'RND', hull: 9, sail: 2, crew: 1, reload: 6.0, spread: 3.0, range: 118, color: '#f2c14e', note: 'PUNCH HOLES' },
  chain: { key: 'chain', label: 'CHAIN', short: 'CHN', hull: 3, sail: 10, crew: 2, reload: 5.2, spread: 4.4, range: 104, color: '#8fd0c6', note: 'TEAR CANVAS' },
  grape: { key: 'grape', label: 'GRAPE', short: 'GRP', hull: 2, sail: 4, crew: 9, reload: 4.6, spread: 5.8, range: 86, color: '#ef8f6a', note: 'SWEEP DECKS' },
};
export const AMMO_ORDER = ['round', 'chain', 'grape'];

// ---- the SPEED / GUNS / HOLD dial --------------------------------------------------------
// Six pips split three ways. Every consequence below is quoted by the HUD.
export function dialEffects(dial, crew, ammoKey = 'round') {
  const ammo = AMMO[ammoKey] ?? AMMO.round;
  const speedMul = 1 + 0.075 * dial.speed - 0.022 * dial.guns - 0.028 * dial.hold + 0.006 * crew.sail;
  const reloadSec = Math.max(
    1.4,
    ammo.reload * (1 - 0.06 * dial.guns) - 0.09 * crew.gun + 0.12 * dial.hold,
  );
  const cargoCap = 8 + 4 * dial.hold;
  const damageMul = 1 + 0.05 * dial.guns + 0.008 * crew.gun;
  const turnMul = 1 + 0.005 * crew.sail - 0.015 * dial.hold;
  return { speedMul, reloadSec, cargoCap, damageMul, turnMul };
}

export function dialPenaltyLabel(dial) {
  return [
    dial.guns ? `GUNS ${dial.guns} −${(2.2 * dial.guns).toFixed(1)}% SPD` : '',
    dial.hold ? `HOLD ${dial.hold} −${(2.8 * dial.hold).toFixed(1)}% SPD` : '',
    dial.speed ? `SPD ${dial.speed} +${(7.5 * dial.speed).toFixed(1)}%` : '',
  ].filter(Boolean).join(' · ');
}

// ---- crew stations -----------------------------------------------------------------------
export const STATIONS = [
  { key: 'sail', label: 'SAIL', crew: 'Topmen' },
  { key: 'gun', label: 'GUN', crew: 'Gunners' },
  { key: 'carp', label: 'CARP', crew: 'Carpenter' },
  { key: 'look', label: 'LOOK', crew: 'Lookout' },
];

export function stationEffect(key, crew) {
  const n = crew[key] ?? 0;
  switch (key) {
    case 'sail': return `+${(0.6 * n).toFixed(1)}% SPEED · +${(0.5 * n).toFixed(1)}% TURN`;
    case 'gun': return `−${(0.09 * n).toFixed(2)}s RELOAD · +${(0.8 * n).toFixed(1)}% HIT`;
    case 'carp': return `+${(0.02 * n).toFixed(2)} HULL/s REPAIR`;
    case 'look': return `+${(0.9 * n).toFixed(1)}% SURVEY · +${(2.4 * n).toFixed(0)}m SIGHT`;
    default: return '';
  }
}

// ---- sailing -----------------------------------------------------------------------------
/** How much of the wind a ship can use at this heading: 1 running, ~0.62 reaching, ~0.5 close-hauled. */
export function pointOfSail(heading, windTo) {
  const a = Math.cos(heading - windTo);
  return a >= 0 ? 0.62 + 0.38 * a : 0.5 + 0.12 * (1 + a);
}

/** The number the HELM panel shows and the physics uses to accelerate. */
export function hullSpeed(state) {
  const d = dialEffects(state.player.dial, state.player.crew, state.ammo);
  const wind = state.wind.strength / NEUTRAL_WIND;
  const sail = 0.42 + 0.58 * state.player.sail;
  const health = 0.55 + 0.45 * (state.player.hull / HULL_MAX);
  return HULL_SPEED * pointOfSail(state.player.heading, state.wind.to) * sail * wind * d.speedMul * health;
}

// ---- gunnery: THE WIND AIMS YOUR GUNS -----------------------------------------------------
/**
 * The cone, in degrees, the next broadside will actually cover. The wind widens and drifts it;
 * gunners tighten it. `gunArcDeg` is the same number the banner quotes and the sector drawn
 * on the water uses, so the promise and the shot cannot disagree.
 */
export function gunSolution(state) {
  const ammo = AMMO[state.ammo] ?? AMMO.round;
  const d = dialEffects(state.player.dial, state.player.crew, state.ammo);
  const windAngle = angleTo(state.aim.bearing, state.wind.to);
  const cross = Math.abs(Math.sin(windAngle));
  const downwind = Math.max(0, Math.cos(windAngle));
  const windDeg = state.wind.strength * cross * 1.25;
  const spread = ammo.spread + 0.9 * (state.wind.strength / NEUTRAL_WIND) - 0.12 * state.player.crew.gun;
  const arc = spread + windDeg;
  const refit = 1 + 0.08 * (state.player.upgrades?.guns ?? 0);
  const range = (ammo.range + 4 * state.wind.strength * downwind + 2 * state.player.crew.gun) * (0.7 + 0.3 * d.damageMul) * (1 + 0.06 * (state.player.upgrades?.guns ?? 0));
  return {
    arcDeg: arc,
    windDeg,
    spread,
    range,
    halfArc: (arc * Math.PI) / 360,
    damageMul: d.damageMul * refit,
  };
}

function angleTo(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Which broadside a bearing falls on: port (left) or starboard (right). */
export function broadsideOf(heading, bearing) {
  return angleTo(heading, bearing) < 0 ? 'port' : 'starboard';
}

// ---- enemies ------------------------------------------------------------------------------
export const ENEMY_TYPES = {
  vigilant: {
    id: 'vigilant', name: 'HMS VIGILANT', kind: 'REVENUE CUTTER', hull: 130, sails: 90, crew: 18,
    guns: 8, speed: 8.8, range: 96, reload: 7.4, spread: 5.2, bounty: 240, notoriety: 14,
    marked: true, palette: 'navy',
  },
  resolute: {
    id: 'resolute', name: 'HMS RESOLUTE', kind: 'REVENUE SLOOP', hull: 96, sails: 78, crew: 12,
    guns: 5, speed: 7.4, range: 86, reload: 8.6, spread: 6.4, bounty: 130, notoriety: 9,
    marked: false, palette: 'navy',
  },
  merchant: {
    id: 'merchant', name: 'COPPERHOOK TRADER', kind: 'MERCHANT BRIG', hull: 70, sails: 70, crew: 8,
    guns: 0, speed: 6.2, range: 0, reload: 99, spread: 9, bounty: 90, notoriety: 4,
    marked: false, palette: 'ochre',
  },
};

// ---- market ------------------------------------------------------------------------------
export const GOODS = {
  rum: { key: 'rum', label: 'RUM', base: 16, weight: 1 },
  powder: { key: 'powder', label: 'POWDER', base: 24, weight: 1 },
  silk: { key: 'silk', label: 'SILK', base: 46, weight: 2 },
  spice: { key: 'spice', label: 'SPICE', base: 32, weight: 1 },
};
export const GOODS_ORDER = ['rum', 'powder', 'silk', 'spice'];

/** Per-port price for a good on a given day. Buy is this; sell is 86% of it. */
export function marketPrice(port, goodKey, day) {
  const good = GOODS[goodKey];
  const portBias = port.bias?.[goodKey] ?? 1;
  const swing = 1 + 0.14 * Math.sin(day * 0.9 + port.marketSeed + good.base);
  return Math.max(3, Math.round(good.base * portBias * swing));
}

// ---- chart, boss, day --------------------------------------------------------------------
export const CHART_SURVEY_RANGE = 135;
export const DAY_SECONDS = 110;
export const BOSS_HP = 320;
export const BOSS_TRIGGER_NOTORIETY = 55;

export const CAPTAIN = {
  name: 'CAPT. ISLA MARROW',
  ship: 'the brig EMBERCHART',
  quotes: [
    'The sea keeps no secrets from a patient chart.',
    'Every wind is a bargain. I take it.',
    'Nine seas, one serpent, one chart.',
    'A prize is only a story with a cannon in it.',
  ],
  bossQuote: 'She is under us — every gun to the ember!',
};

export const CONTRACT = {
  title: "Take HMS Vigilant's colours",
  text: 'Bring the revenue cutter to heel before Day 6.',
  reward: 240,
  target: 'vigilant',
};
