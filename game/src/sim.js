// The simulation: wind, sailing, broadsides, the dial, crew, prizes, the market, the gaol,
// the shipyard and the Cinderwyrm. Every HUD figure reads from this state or from config.js's
// formulas, so the banner's arc, the reload clock and the shot that leaves the muzzle agree.

import {
  AMMO, AMMO_ORDER, GOODS, GOODS_ORDER, HULL_MAX, SAIL_MAX, CREW_MAX,
  STATIONS, CONTRACT, BOSS_HP, BOSS_TRIGGER_NOTORIETY, DAY_SECONDS, CHART_SURVEY_RANGE,
  CAPTAIN, ENEMY_TYPES, dialEffects, gunSolution, hullSpeed, marketPrice, broadsideOf,
} from './config.js';
import { createWorld } from './world.js';
import { angleDelta, bearingTo, clamp, dist, headingVec, mulberry32, round1 } from './util.js';

const DEG = Math.PI / 180;

export function createGame(seed = 7) {
  const world = createWorld(seed);
  const rng = mulberry32(seed * 982451653);
  const player = {
    x: world.start.x,
    z: world.start.z,
    heading: world.start.heading,
    speed: 4.6,
    sail: 0.72,
    rudder: 0,
    hull: HULL_MAX,
    sails: SAIL_MAX,
    crew: { sail: 6, gun: 8, carp: 5, look: 5 },
    prisoners: 2,
    cargo: { rum: 2, powder: 0, silk: 0, spice: 0 },
    dial: { speed: 2, guns: 2, hold: 2 },
    upgrades: { guns: 0, copper: 0 },
    guns: { port: { ready: 1 }, starboard: { ready: 1 } },
    heel: 0,
  };
  const state = {
    seed,
    world,
    rng,
    time: 0,
    mode: 'title',
    day: 1,
    dayProgress: 0,
    gold: 245,
    notoriety: 12,
    chart: 0,
    prizes: 0,
    ammo: 'round',
    wind: { to: 1.45, strength: 12.4, gust: 0 },
    aim: { bearing: -0.32, range: 90, side: 'port', active: true },
    player,
    ships: makeFleet(world),
    boss: null,
    bossDefeated: false,
    contract: { ...CONTRACT, state: 'open', progress: 0 },
    pickups: world.pickups.map((p) => ({ ...p, taken: false })),
    effects: [],
    floats: [],
    events: [],
    card: null,
    banner: null,
    docked: null,
    ledgerOpen: false,
    ledgerTab: 'chart',
    nearestPort: null,
    camHeading: player.heading,
    camShake: 0,
    flash: 0,
    controls: { rudder: 0, sail: 0 },
    shotMode: null,
    quoteIndex: 0,
    stats: { shots: 0, hits: 0, sunk: 0 },
  };
  state.chart = chartPercent(state);
  return state;
}

function makeFleet(world) {
  const spawn = (id, x, z, heading, overrides = {}) => {
    const type = ENEMY_TYPES[id];
    return {
      ...type,
      x, z, heading, speed: 5,
      hullMax: type.hull,
      sailsMax: type.sails,
      crewMax: type.crew,
      t: 1.2 + Math.random() * 1.5,
      alive: true,
      fireT: 2,
      wake: [],
      ...overrides,
    };
  };
  return [
    spawn('vigilant', -22, 52, 3.45),
    spawn('resolute', 40, 74, 3.7),
    spawn('merchant', 88, 34, 2.3, { speed: 4.4 }),
  ];
}

// ---- derived values the HUD quotes -------------------------------------------------------

export function crewTotal(state) {
  const crew = state.player.crew;
  return STATIONS.reduce((sum, s) => sum + (crew[s.key] ?? 0), 0);
}

export function totalCargo(state) {
  return GOODS_ORDER.reduce((sum, key) => sum + (state.player.cargo[key] ?? 0) * GOODS[key].weight, 0);
}

export function chartPercent(state) {
  const total = state.world.islands.length || 1;
  const found = state.world.islands.filter((i) => i.discovered).length;
  return Math.round((found / total) * 100);
}

export function reloadSeconds(state) {
  return dialEffects(state.player.dial, state.player.crew, state.ammo).reloadSec;
}

/** Everything the HELM strip and dial panel print, all derived in one place. */
export function derived(state) {
  const d = dialEffects(state.player.dial, state.player.crew, state.ammo);
  return {
    speedMul: d.speedMul,
    reloadSec: d.reloadSec,
    cargoCap: d.cargoCap,
    damageMul: d.damageMul,
    turnMul: d.turnMul,
    hullSpeed: hullSpeed(state) * (1 + 0.06 * state.player.upgrades.copper),
    arc: gunSolution(state),
  };
}

export function headTo(state, port) {
  const dock = port.dock;
  state.aim.bearing = bearingTo(state.player.x, state.player.z, dock.x, dock.z);
  state.aim.active = true;
}

// ---- player commands ---------------------------------------------------------------------

export function setAim(state, bearing) {
  state.aim.bearing = bearing;
  state.aim.side = broadsideOf(state.player.heading, bearing);
  state.aim.active = true;
}

export function adjustDial(state, key, delta) {
  const dial = state.player.dial;
  if (delta > 0) {
    if (dial[key] >= 6) return false;
    dial[key] += 1;
  } else {
    if (dial[key] <= 0) return false;
    dial[key] -= 1;
  }
  return true;
}

export function allocateCrew(state, key, delta) {
  const crew = state.player.crew;
  if (!(key in crew)) return false;
  if (delta > 0) {
    // move one hand from the largest other station
    const donor = STATIONS.map((s) => s.key)
      .filter((k) => k !== key)
      .sort((a, b) => crew[b] - crew[a])[0];
    if (!donor || crew[donor] <= 1) return false;
    crew[donor] -= 1;
    crew[key] += 1;
  } else {
    if (crew[key] <= 1) return false;
    const receiver = STATIONS.map((s) => s.key)
      .filter((k) => k !== key)
      .sort((a, b) => crew[a] - crew[b])[0];
    crew[key] -= 1;
    crew[receiver] += 1;
  }
  return true;
}

export function chooseAmmo(state, key) {
  if (!AMMO[key]) return;
  state.ammo = key;
}

export function adjustSail(state, delta) {
  state.player.sail = clamp(state.player.sail + delta, 0, 1);
}

/** Fire one broadside. Returns which side fired, or null while it is still reloading. */
export function fireBroadside(state, side = state.aim.side) {
  if (state.mode !== 'sail' || state.card) return null;
  const gun = state.player.guns[side];
  if (!gun || gun.ready < 1) return null;
  gun.ready = 0;
  const sol = gunSolution(state);
  const player = state.player;
  const sideSign = side === 'port' ? -1 : 1;
  const fwd = headingVec(player.heading);
  const right = { x: Math.cos(player.heading), z: -Math.sin(player.heading) };
  const muzzle = {
    x: player.x + fwd.x * 1.6 + right.x * 2.2 * sideSign,
    z: player.z + fwd.z * 1.6 + right.z * 2.2 * sideSign,
  };
  // A shot lands somewhere inside the very cone the canvas draws.
  const jitter = (state.rng() - 0.5) * sol.arcDeg * DEG;
  const shotBearing = state.aim.bearing + jitter;
  const reach = sol.range * (0.96 + state.rng() * 0.08);
  const impact = {
    x: player.x + Math.sin(shotBearing) * reach,
    z: player.z + Math.cos(shotBearing) * reach,
  };
  state.stats.shots++;
  state.effects.push({ kind: 'tracer', from: muzzle, to: impact, t: 0, dur: 1.05, color: AMMO[state.ammo].color });
  state.effects.push({ kind: 'smoke', x: muzzle.x, z: muzzle.z, y: 2.4, t: 0, dur: 1.6, size: 3.4, color: '#d8c7ae' });
  state.effects.push({ kind: 'flash', x: muzzle.x, z: muzzle.z, t: 0, dur: 0.22 });
  state.camShake = Math.max(state.camShake, 5);
  state.events.push({ type: 'cannon' });
  state.aim.range = reach;

  let struck = false;
  for (const ship of state.ships) {
    if (!ship.alive) continue;
    const b = bearingTo(player.x, player.z, ship.x, ship.z);
    const d = dist(player.x, player.z, ship.x, ship.z);
    const beam = Math.atan2(3.4, Math.max(9, d));
    if (d < reach + 4 && Math.abs(angleDelta(shotBearing, b)) < beam) {
      hitShip(state, ship, AMMO[state.ammo], sol.damageMul);
      struck = true;
      state.stats.hits++;
      break;
    }
  }
  if (!struck && state.boss) {
    const b = bearingTo(player.x, player.z, state.boss.x, state.boss.z);
    const d = dist(player.x, player.z, state.boss.x, state.boss.z);
    if (d < reach + 12 && Math.abs(angleDelta(shotBearing, b)) < Math.atan2(9, Math.max(12, d)) + sol.halfArc) {
      hitBoss(state, AMMO[state.ammo], sol.damageMul);
      struck = true;
      state.stats.hits++;
    }
  }
  if (!struck) {
    state.effects.push({ kind: 'splash', x: impact.x, z: impact.z, t: 0, dur: 1.1, size: 1.4 });
  }
  return side;
}

function hitShip(state, ship, ammo, mul) {
  const dmg = 0.7 + state.rng() * 0.6;
  ship.hull -= ammo.hull * mul * dmg;
  ship.sails -= ammo.sail * mul * dmg;
  ship.crew = Math.max(0, ship.crew - Math.round(ammo.crew * mul * 0.4));
  state.effects.push({ kind: 'burst', x: ship.x, z: ship.z, t: 0, dur: 0.7, size: 1.2 });
  state.effects.push({ kind: 'smoke', x: ship.x, z: ship.z, y: 2.5, t: 0, dur: 2.2, size: 2.6, color: '#4b3a34' });
  state.floats.push({ x: ship.x, z: ship.z, text: `-${Math.round(ammo.hull * mul)} HULL`, t: 0, color: '#ffcf8a' });
  state.events.push({ type: 'hit' });
  if (ship.hull <= 0) sinkShip(state, ship);
}

function sinkShip(state, ship) {
  if (!ship.alive) return;
  ship.alive = false;
  state.effects.push({ kind: 'burst', x: ship.x, z: ship.z, t: 0, dur: 1.4, size: 3.2 });
  state.effects.push({ kind: 'smoke', x: ship.x, z: ship.z, y: 2, t: 0, dur: 3, size: 4.5, color: '#3b2b27' });
  state.stats.sunk++;
  state.gold += ship.bounty;
  state.notoriety = clamp(state.notoriety + ship.notoriety, 0, 100);
  state.prizes += 1;
  state.events.push({ type: 'win' });
  state.floats.push({ x: ship.x, z: ship.z, text: `+${ship.bounty}g PRIZE`, t: 0, color: '#ffd479' });
  if (ship.id === 'vigilant' && state.contract.state === 'open') {
    takePrizeCard(state, ship);
  }
}

export function awardPrizeCard(state, ship) {
  takePrizeCard(state, ship);
}

function takePrizeCard(state, ship) {
  state.contract.state = 'done';
  const d = derived(state);
  state.card = {
    kind: 'prize',
    kicker: 'CONTRACT FULFILLED',
    title: 'PRIZE TAKEN',
    ship: ship.name,
    subtitle: `${ship.kind} · MARKED PRIZE · THE CINDERWYRM STIRRED`,
    rows: [
      ['SALVAGE PAID', `+${ship.bounty} GOLD`],
      ['CONTRACT BONUS', `+${CONTRACT.reward} GOLD`],
      ['NOTORIETY', `+${ship.notoriety} → ${state.notoriety}`],
      ['CHART SURVEYED', `${state.chart}%`],
      ['DAY', `${state.day}`],
      ['GUNS NEXT BROADSIDE', `${round1(d.arc.arcDeg)}° ARC`],
    ],
    footer: 'Ember Isle is smoking on the chart. The serpent has your scent now.',
    action: 'HEAVE TO',
  };
  state.gold += CONTRACT.reward;
  state.mode = 'card';
  state.quoteIndex = (state.quoteIndex + 1) % CAPTAIN.quotes.length;
}

function hitBoss(state, ammo, mul) {
  const boss = state.boss;
  if (!boss) return;
  const dmg = (ammo.hull * 0.8 + ammo.sail * 0.25) * mul * (0.85 + state.rng() * 0.4);
  boss.hp -= dmg;
  boss.hurt = 0.3;
  state.effects.push({ kind: 'burst', x: boss.x, z: boss.z, t: 0, dur: 0.5, size: 1.4 });
  state.floats.push({ x: boss.x, z: boss.z, text: `-${Math.round(dmg)} WYRM`, t: 0, color: '#ff9a5a' });
  state.events.push({ type: 'hit' });
  if (boss.hp <= 0) {
    boss.hp = 0;
    state.bossDefeated = true;
    state.boss = null;
    state.gold += 500;
    state.notoriety = clamp(state.notoriety + 25, 0, 100);
    state.effects.push({ kind: 'burst', x: boss.x, z: boss.z, t: 0, dur: 2.4, size: 5 });
    state.card = {
      kind: 'wyrm',
      kicker: 'THE NINE SEAS ARE YOURS',
      title: 'THE WYRM IS SLAIN',
      ship: 'THE CINDERWYRM',
      subtitle: 'Emberglass scatters across the Lantern Sea.',
      rows: [
        ['WYRM BOUNTY', '+500 GOLD'],
        ['PRIZES TAKEN', `${state.prizes}`],
        ['CHART SURVEYED', `${state.chart}%`],
        ['DAYS AT SEA', `${state.day}`],
        ['NOTORIETY', `${state.notoriety}`],
        ['THE EMBERCHART', 'STILL AFLOAT'],
      ],
      footer: 'Capt. Marrow inks the last blank water and signs it with a match.',
      action: 'SAIL THE NINE SEAS',
    };
    state.mode = 'card';
    state.events.push({ type: 'boss-down' });
  }
}

// ---- world update ------------------------------------------------------------------------

export function update(state, dt) {
  state.time += dt;
  updateWind(state, dt);
  updateEffects(state, dt);
  state.flash = Math.max(0, state.flash - dt * 2);
  state.camShake = Math.max(0, state.camShake - dt * 22);
  state.aim.active = true;
  if (state.mode !== 'sail' || state.card) return;

  updatePlayer(state, dt);
  updateGuns(state, dt);
  updateFleet(state, dt);
  updateBoss(state, dt);
  updatePickups(state, dt);
  updateChart(state);
  updateDay(state, dt);

  if (state.player.hull <= 0) {
    state.mode = 'card';
    state.card = {
      kind: 'lost',
      kicker: 'THE SEA KEEPS ITS OWN',
      title: 'SHIP LOST',
      ship: 'THE EMBERCHART',
      subtitle: `Taken on day ${state.day} in the Lantern Sea.`,
      rows: [
        ['PRIZES TAKEN', `${state.prizes}`],
        ['CHART SURVEYED', `${state.chart}%`],
        ['GOLD ABOARD', `${state.gold}`],
        ['NOTORIETY', `${state.notoriety}`],
        ['BROADSIDES FIRED', `${state.stats.shots}`],
        ['HITS LANDED', `${state.stats.hits}`],
      ],
      footer: 'Somewhere below, a lantern still burns in the captain’s cabin.',
      action: 'NEW VOYAGE',
    };
  }
}

function updateWind(state, dt) {
  const w = state.wind;
  w.to += Math.sin(state.time * 0.045) * 0.02 * dt;
  w.strength = clamp(12.4 + Math.sin(state.time * 0.11) * 1.9 + Math.sin(state.time * 0.31) * 0.8, 7, 17);
  w.gust = Math.sin(state.time * 0.7) * 0.4;
}

function updatePlayer(state, dt) {
  const p = state.player;
  const controls = state.controls;
  const d = derived(state);
  p.rudder = controls.rudder;
  const speedFactor = 0.18 + 0.045 * p.speed;
  p.heading += p.rudder * speedFactor * d.turnMul * dt * (0.55 + 0.45 * p.sail);
  p.heading = ((p.heading + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

  if (controls.sail !== 0) {
    p.sail = clamp(p.sail + controls.sail * dt * 0.55, 0, 1);
    controls.sail = 0;
  }
  const target = hullSpeed(state) * (1 + 0.06 * p.upgrades.copper);
  const accel = target > p.speed ? 1.15 : 2.3;
  p.speed += clamp(target - p.speed, -accel * dt, accel * dt);
  if (p.speed < 0.05) p.speed = 0;
  const fwd = headingVec(p.heading);
  p.x = clamp(p.x + fwd.x * p.speed * dt, -state.world.bounds, state.world.bounds);
  p.z = clamp(p.z + fwd.z * p.speed * dt, -state.world.bounds, state.world.bounds);
  p.heel = clamp(Math.sin(p.heading - state.wind.to) * 0.55 + (p.rudder * 0.3), -1, 1) * (0.4 + 0.6 * p.speed / 9);

  // Carpenters work the pumps whether or not there is a fight.
  const carp = p.crew.carp;
  if (p.hull > 0 && p.hull < HULL_MAX) p.hull = Math.min(HULL_MAX, p.hull + 0.02 * carp * dt);
  if (p.sails < SAIL_MAX) p.sails = Math.min(SAIL_MAX, p.sails + 0.012 * carp * dt);

  // Closest harbour, for the DOCK prompt and the ledger header.
  state.nearestPort = null;
  for (const port of state.world.ports) {
    if (dist(p.x, p.z, port.dock.x, port.dock.z) < 28) {
      state.nearestPort = port;
      break;
    }
  }

}

function updateGuns(state, dt) {
  const reload = reloadSeconds(state);
  for (const side of ['port', 'starboard']) {
    const gun = state.player.guns[side];
    gun.ready = Math.min(1, gun.ready + dt / reload);
  }
}

function updateFleet(state, dt) {
  for (const ship of state.ships) {
    if (!ship.alive) continue;
    const p = state.player;
    const dx = p.x - ship.x;
    const dz = p.z - ship.z;
    const d = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    const wanted = d > 72 ? bearing : bearing + 1.15;
    ship.heading += clamp(angleDelta(ship.heading, wanted), -dt * 0.5, dt * 0.5);
    const speed = ship.speed * (0.55 + 0.45 * (ship.sails / ship.sailsMax));
    ship.speedNow = speed;
    const fwd = headingVec(ship.heading);
    ship.x += fwd.x * speed * dt;
    ship.z += fwd.z * speed * dt;
    ship.t = Math.min(99, ship.t + dt);
    ship.fireT -= dt;

    const muzzleDist = 3.2;
    ship.gunX = ship.x + Math.cos(ship.heading) * muzzleDist;
    ship.gunZ = ship.z - Math.sin(ship.heading) * muzzleDist;

    if (ship.guns > 0 && d < ship.range && ship.fireT <= 0) {
      const broad = ship.heading + (Math.sin(state.time * 0.7 + ship.x) > 0 ? 1 : -1) * Math.PI / 2;
      if (Math.abs(angleDelta(broad, bearing)) < 0.9) {
        ship.fireT = ship.reload;
        enemyFire(state, ship, d);
      }
    }
  }
}

function enemyFire(state, ship, distance) {
  const p = state.player;
  const muzzle = { x: ship.gunX, z: ship.gunZ };
  const jitter = (state.rng() - 0.5) * 0.16;
  const b = bearingTo(ship.x, ship.z, p.x, p.z) + jitter;
  const reach = Math.max(12, distance * (0.9 + state.rng() * 0.18));
  const impact = { x: ship.x + Math.sin(b) * reach, z: ship.z + Math.cos(b) * reach };
  state.effects.push({ kind: 'tracer', from: muzzle, to: impact, t: 0, dur: 0.9, color: '#ff9b6a' });
  state.effects.push({ kind: 'smoke', x: muzzle.x, z: muzzle.z, y: 2.2, t: 0, dur: 1.4, size: 2.8, color: '#b8a48c' });
  state.events.push({ type: 'cannon', distant: true });
  const hitChance = clamp(0.66 - distance / 260 - p.speed * 0.012, 0.12, 0.6);
  state.pending = state.pending ?? [];
  state.pending.push({ t: 0.55, hit: state.rng() < hitChance, ship: ship.id, impact });
}

function updatePending(state, dt) {
  if (!state.pending) return;
  for (const shot of state.pending) {
    shot.t -= dt;
    if (shot.t > 0) continue;
    if (shot.hit) {
      const p = state.player;
      p.hull = Math.max(0, p.hull - (5 + state.rng() * 5));
      p.sails = Math.max(0, p.sails - 4);
      if (state.rng() < 0.3) loseCrew(state, 1);
      state.camShake = Math.max(state.camShake, 8);
      state.flash = 0.55;
      state.floats.push({ x: p.x, z: p.z, text: 'HULL HIT', t: 0, color: '#ff8a6a' });
      state.effects.push({ kind: 'burst', x: p.x, z: p.z, t: 0, dur: 0.7, size: 1.6 });
      state.events.push({ type: 'hit', incoming: true });
    } else {
      state.effects.push({ kind: 'splash', x: shot.impact.x, z: shot.impact.z, t: 0, dur: 1.1, size: 1.8 });
    }
  }
  state.pending = state.pending.filter((s) => s.t > 0);
}

function loseCrew(state, n) {
  const crew = state.player.crew;
  for (let i = 0; i < n; i++) {
    const key = ['sail', 'gun', 'carp', 'look'].sort((a, b) => crew[b] - crew[a])[0];
    if (crew[key] > 1) crew[key] -= 1;
  }
}

// ---- the Cinderwyrm ----------------------------------------------------------------------

export function summonBoss(state) {
  if (state.boss || state.bossDefeated) return;
  const p = state.player;
  const angle = Math.atan2(p.x - p.z * 0.2, -260);
  state.boss = {
    x: p.x + Math.sin(p.heading) * 108,
    z: p.z + Math.cos(p.heading) * 108,
    angle: 0.4,
    hp: BOSS_HP,
    maxHp: BOSS_HP,
    fireT: 4.2,
    hurt: 0,
    segments: 9,
    radius: 62,
    rise: 0,
    trail: [{ x: p.x + Math.sin(p.heading) * 108, z: p.z + Math.cos(p.heading) * 108 }],
    trailT: 0,
  };
  state.banner = {
    kind: 'boss',
    title: 'THE CINDERWYRM RISES!',
    sub: `Emberglass cracks the Lantern Sea · Day ${state.day}`,
    quote: CAPTAIN.bossQuote,
    t: 7,
  };
  state.events.push({ type: 'boss' });
  state.camShake = 12;
}

function updateBoss(state, dt) {
  if (!state.boss && state.mode === 'sail' && !state.bossDefeated) {
    const done = state.contract.state === 'done';
    if (done || state.notoriety >= BOSS_TRIGGER_NOTORIETY) {
      state.bossDelay = (state.bossDelay ?? 2.2) - dt;
      if (state.bossDelay <= 0) summonBoss(state);
    }
  }
  if (state.banner && state.banner.kind === 'boss') {
    state.banner.t -= dt;
    if (state.banner.t <= 0) state.banner = null;
  }
  const boss = state.boss;
  if (!boss) return;
  boss.rise = Math.min(1, boss.rise + dt * 0.5);
  boss.hurt = Math.max(0, boss.hurt - dt);
  const p = state.player;
  boss.angle += dt * 0.22;
  const targetX = p.x + Math.cos(boss.angle) * boss.radius;
  const targetZ = p.z + Math.sin(boss.angle) * boss.radius;
  boss.x += (targetX - boss.x) * Math.min(1, dt * 0.6);
  boss.z += (targetZ - boss.z) * Math.min(1, dt * 0.6);
  boss.trailT -= dt;
  if (boss.trailT <= 0) {
    boss.trailT = 0.055;
    boss.trail.unshift({ x: boss.x, z: boss.z });
    if (boss.trail.length > 42) boss.trail.length = 42;
  }
  boss.fireT -= dt;
  if (boss.fireT <= 0) {
    boss.fireT = 7.4 + state.rng() * 1.6;
    state.effects.push({ kind: 'breath', x: boss.x, z: boss.z, to: { x: p.x, z: p.z }, t: 0, dur: 1.5 });
    // A fast, well-handled brig can slip the ember breath.
    const slip = clamp(0.18 + p.speed * 0.045, 0.18, 0.62);
    if (state.rng() < slip) {
      state.effects.push({ kind: 'splash', x: p.x + 16, z: p.z, t: 0, dur: 1.2, size: 2.2 });
      state.floats.push({ x: p.x, z: p.z, text: 'BREATH SLIPPED', t: 0, color: '#cfe8e0' });
    } else {
      state.player.hull = Math.max(0, state.player.hull - 5);
      state.player.sails = Math.max(0, state.player.sails - 4);
      loseCrew(state, state.rng() < 0.4 ? 1 : 0);
      state.flash = 0.7;
      state.camShake = 14;
    }
    state.events.push({ type: 'boss-fire' });
  }
}

// ---- pickups, chart, day -----------------------------------------------------------------

function updatePickups(state, dt) {
  const p = state.player;
  for (const item of state.pickups) {
    if (item.taken) continue;
    const drift = Math.sin(state.time * 0.4 + item.drift) * 0.8;
    if (dist(p.x, p.z, item.x + drift, item.z) < 8) {
      item.taken = true;
      state.gold += item.gold;
      state.effects.push({ kind: 'burst', x: item.x, z: item.z, t: 0, dur: 0.9, size: 1.1 });
      state.floats.push({ x: item.x, z: item.z, text: `+${item.gold}g · ${AMMO[item.ammo].label}`, t: 0, color: '#ffe6a3' });
      state.events.push({ type: 'coin' });
    }
  }
}

function updateChart(state) {
  // The lookout's eyes widen the survey ring; the chart fills as water is actually sailed.
  const look = state.player.crew.look;
  const ring = CHART_SURVEY_RANGE * (1 + 0.009 * look);
  for (const island of state.world.islands) {
    if (island.discovered) continue;
    if (dist(state.player.x, state.player.z, island.x, island.z) < ring) {
      island.discovered = true;
      state.events.push({ type: 'chart' });
      state.floats.push({ x: island.x, z: island.z, text: `CHARTED · ${island.name}`, t: 0, color: '#cfe8e0' });
    }
  }
  state.chart = chartPercent(state);
}

function updateDay(state, dt) {
  state.dayProgress += dt;
  if (state.dayProgress >= DAY_SECONDS) {
    state.dayProgress -= DAY_SECONDS;
    state.day += 1;
    state.events.push({ type: 'bell' });
  }
}

function updateEffects(state, dt) {
  for (const e of state.effects) e.t += dt;
  state.effects = state.effects.filter((e) => e.t < e.dur);
  for (const f of state.floats) f.t += dt;
  state.floats = state.floats.filter((f) => f.t < 2.6);
  updatePending(state, dt);
}

// ---- harbour business --------------------------------------------------------------------

export function dockAt(state, port) {
  if (!port) return false;
  state.docked = port;
  state.ledgerOpen = true;
  state.ledgerTab = 'chart';
  state.mode = 'ledger';
  state.day += 1;
  state.dayProgress = 0;
  state.events.push({ type: 'bell' });
  return true;
}

export function undock(state) {
  state.docked = null;
  state.ledgerOpen = false;
  state.mode = 'sail';
}

export function buyGood(state, port, goodKey, qty = 1) {
  const price = marketPrice(port, goodKey, state.day);
  const cap = dialEffects(state.player.dial, state.player.crew, state.ammo).cargoCap;
  const used = totalCargo(state) + GOODS[goodKey].weight * qty;
  if (used > cap) return { ok: false, why: 'HOLD FULL' };
  if (state.gold < price * qty) return { ok: false, why: 'NO GOLD' };
  state.gold -= price * qty;
  state.player.cargo[goodKey] += qty;
  state.events.push({ type: 'coin' });
  return { ok: true };
}

export function sellGood(state, port, goodKey, qty = 1) {
  const have = state.player.cargo[goodKey] ?? 0;
  if (have < qty) return { ok: false, why: 'NO CARGO' };
  const price = Math.round(marketPrice(port, goodKey, state.day) * 0.86);
  state.gold += price * qty;
  state.player.cargo[goodKey] -= qty;
  state.events.push({ type: 'coin' });
  return { ok: true };
}

export function shipyardRepair(state) {
  const missing = HULL_MAX - state.player.hull;
  if (missing < 1) return { ok: false, why: 'HULL SOUND' };
  const cost = Math.ceil(missing * 2.2);
  if (state.gold < cost) return { ok: false, why: `${cost}g NEEDED` };
  state.gold -= cost;
  state.player.hull = HULL_MAX;
  state.player.sails = Math.min(SAIL_MAX, state.player.sails + 30);
  state.events.push({ type: 'hammer' });
  return { ok: true, cost };
}

export function shipyardHire(state) {
  const total = crewTotal(state);
  if (total >= CREW_MAX) return { ok: false, why: 'NO BERTHS' };
  if (state.gold < 26) return { ok: false, why: '26g NEEDED' };
  state.gold -= 26;
  state.player.crew.sail += 1;
  state.events.push({ type: 'coin' });
  return { ok: true };
}

export function shipyardRefit(state, key) {
  const cost = key === 'guns' ? 180 : 160;
  const level = state.player.upgrades[key] ?? 0;
  if (level >= 2) return { ok: false, why: 'FULL REFIT' };
  if (state.gold < cost) return { ok: false, why: `${cost}g NEEDED` };
  state.gold -= cost;
  state.player.upgrades[key] = level + 1;
  state.events.push({ type: 'hammer' });
  return { ok: true };
}

export function gaolRansom(state) {
  if (state.player.prisoners < 1) return { ok: false, why: 'GAOL EMPTY' };
  state.player.prisoners -= 1;
  state.gold += 16;
  state.events.push({ type: 'coin' });
  return { ok: true };
}

export function gaolPress(state) {
  if (state.player.prisoners < 1) return { ok: false, why: 'GAOL EMPTY' };
  if (crewTotal(state) >= CREW_MAX) return { ok: false, why: 'NO BERTHS' };
  state.player.prisoners -= 1;
  state.player.crew.sail += 1;
  state.notoriety = clamp(state.notoriety + 2, 0, 100);
  return { ok: true };
}

export function consumeEvents(state) {
  const events = state.events;
  state.events = [];
  return events;
}
