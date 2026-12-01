// Deterministic staging for the four hand-in screenshots. These are not mock-ups: each shot
// builds a real simulation state that the same renderer, HUD and ledger draw live. The cover
// is the opening frame of the game; the tack is a broadside in a turn; the ledger is the
// captain's chart table; the run is the prize-taken card.

import { chartPercent, setAim, awardPrizeCard } from './sim.js';
import { AMMO } from './config.js';

export function setupShot(state, name) {
  state.shotMode = name;
  state.mode = 'sail';
  state.card = null;
  state.banner = null;
  state.effects = [];
  state.floats = [];
  state.pending = [];
  const p = state.player;

  const ship = (id) => state.ships.find((s) => s.id === id);

  if (name === 'cover') {
    state.day = 3;
    state.gold = 268;
    state.notoriety = 34;
    state.prizes = 1;
    state.quoteIndex = 2;
    state.ammo = 'round';
    p.x = 0; p.z = 0; p.heading = 0.03; p.speed = 6.3; p.sail = 0.82;
    p.hull = 84; p.sails = 73; p.dial = { speed: 2, guns: 3, hold: 1 };
    p.crew = { sail: 7, gun: 9, carp: 4, look: 4 };
    p.guns.port.ready = 0.74;
    p.guns.starboard.ready = 0.36;
    p.cargo = { rum: 2, powder: 1, silk: 0, spice: 0 };
    p.heel = 0.18;

    const v = ship('vigilant');
    v.x = 14; v.z = 58; v.heading = 3.32; v.hull = 88; v.sails = 60; v.t = 3;
    const r = ship('resolute');
    r.x = 54; r.z = 98; r.heading = 3.72; r.hull = 96; r.sails = 78;
    const m = ship('merchant');
    m.x = -38; m.z = 100; m.heading = 1.9; m.sails = 70;

    for (const island of state.world.islands) {
      island.discovered = ['morrow', 'lantern', 'ashen', 'copper'].includes(island.id);
    }
    state.chart = chartPercent(state);
    for (const item of state.pickups) item.taken = item.id !== 'crate-1';
    state.pickups[0].x = -26;
    state.pickups[0].z = 50;
    setAim(state, Math.atan2(v.x - p.x, v.z - p.z) + 0.075);
    state.aim.range = 100;

    state.effects.push({ kind: 'smoke', x: v.x - 3, z: v.z, y: 3, t: 0.5, dur: 2.6, size: 1.6, color: '#c9b49a' });
    state.effects.push({ kind: 'flash', x: 16, z: 70, t: 0.1, dur: 0.22 });
    state.effects.push({ kind: 'splash', x: 40, z: 78, t: 0.25, dur: 1.1, size: 1.4 });
    state.effects.push({ kind: 'smoke', x: 38, z: 77, y: 1.4, t: 0.3, dur: 1.7, size: 0.9, color: '#d6c8b0' });
    state.contract.state = 'open';
    state.contract.progress = 0;
    state.floats.push({ x: v.x, z: v.z, text: 'MARKED PRIZE', t: 0.4, color: '#ffd479' });
  }

  if (name === 'tack') {
    state.day = 4;
    state.gold = 312;
    state.notoriety = 39;
    state.prizes = 1;
    state.quoteIndex = 1;
    state.ammo = 'chain';
    p.x = 40; p.z = -10; p.heading = 4.05; p.speed = 2.4; p.sail = 0.9;
    p.hull = 68; p.sails = 57; p.dial = { speed: 1, guns: 4, hold: 1 };
    p.crew = { sail: 8, gun: 9, carp: 4, look: 3 };
    p.guns.port.ready = 0.32;
    p.guns.starboard.ready = 0.9;
    p.heel = -0.8;

    const v = ship('vigilant');
    v.x = 20; v.z = -50; v.heading = 1.3; v.hull = 70; v.sails = 44;
    const r = ship('resolute');
    r.x = -5; r.z = -15; r.heading = 0.9; r.hull = 55; r.sails = 40;
    const m = ship('merchant');
    m.x = 300; m.z = 300;
    for (const island of state.world.islands) {
      island.discovered = ['morrow', 'lantern', 'ashen', 'copper'].includes(island.id);
    }
    state.chart = chartPercent(state);
    for (const item of state.pickups) item.taken = true;
    setAim(state, Math.atan2(v.x - p.x, v.z - p.z));

    // Player's port broadside in the air toward the cutter.
    state.effects.push(tracer({ x: 39, z: -12 }, { x: 22, z: -48 }, 0.45, AMMO.chain.color));
    state.effects.push({ kind: 'flash', x: 39, z: -12, t: 0.2, dur: 0.22 });
    state.effects.push({ kind: 'smoke', x: 38, z: -14, y: 2.6, t: 0.3, dur: 2.1, size: 3.2, color: '#d9c8ae' });
    // Starboard guns at the sloop, and her return fire.
    state.effects.push(tracer({ x: 41, z: -8 }, { x: -3, z: -14 }, 0.7, AMMO.chain.color));
    state.effects.push(tracer({ x: -7, z: -14 }, { x: 31, z: -3 }, 0.5, '#ff9b6a'));
    state.effects.push({ kind: 'splash', x: 33, z: 0, t: 0.3, dur: 1.4, size: 2.4 });
    state.effects.push({ kind: 'splash', x: 24, z: -44, t: 0.5, dur: 1.2, size: 1.8 });
    state.effects.push({ kind: 'smoke', x: -6, z: -16, y: 2.4, t: 0.4, dur: 2, size: 2.6, color: '#c6b49c' });
    state.effects.push({ kind: 'smoke', x: 18, z: -47, y: 2.2, t: 0.35, dur: 2, size: 1.2, color: '#7a6a5c' });
    state.effects.push({ kind: 'burst', x: -3, z: -13, t: 0.2, dur: 0.8, size: 1.4 });
  }

  if (name === 'ledger') {
    state.day = 5;
    state.gold = 386;
    state.notoriety = 41;
    state.prizes = 2;
    state.quoteIndex = 0;
    p.x = -72; p.z = 44; p.heading = 0; p.speed = 0;
    p.hull = 71; p.sails = 62;
    p.prisoners = 3;
    p.cargo = { rum: 3, powder: 1, silk: 1, spice: 0 };
    p.dial = { speed: 2, guns: 2, hold: 2 };
    p.upgrades = { guns: 1, copper: 0 };
    p.guns.port.ready = 0.85;
    p.guns.starboard.ready = 0.55;
    for (const island of state.world.islands) {
      island.discovered = ['morrow', 'lantern', 'ashen', 'copper', 'gullrock'].includes(island.id);
    }
    state.chart = chartPercent(state);
    for (const item of state.pickups) item.taken = item.id === 'crate-1';
    const port = state.world.ports.find((x) => x.name === 'MORROW QUAY');
    state.docked = port;
    state.ledgerOpen = true;
    state.mode = 'ledger';
    state.aim.bearing = 1.4;
  }

  if (name === 'run') {
    state.day = 4;
    state.gold = 431;
    state.notoriety = 38;
    state.prizes = 2;
    state.quoteIndex = 3;
    p.x = 36; p.z = 188; p.heading = 0.02; p.speed = 4.2; p.sail = 0.62;
    p.hull = 57; p.sails = 48;
    p.cargo = { rum: 3, powder: 2, silk: 1, spice: 0 };
    p.guns.port.ready = 1;
    p.guns.starboard.ready = 0.2;
    for (const island of state.world.islands) {
      island.discovered = ['morrow', 'lantern', 'ashen', 'copper', 'ember', 'gullrock'].includes(island.id);
    }
    state.chart = chartPercent(state);
    for (const item of state.pickups) item.taken = true;
    const v = ship('vigilant');
    v.alive = false;
    v.x = 8; v.z = 214; v.hull = 0;
    const r = ship('resolute');
    r.x = -18; r.z = 206; r.heading = 2.4; r.hull = 22; r.sails = 20;
    const m = ship('merchant');
    m.x = 400; m.z = 400;
    state.effects.push({ kind: 'smoke', x: 8, z: 214, y: 2, t: 0.3, dur: 4, size: 4.4, color: '#3b2b27' });
    state.effects.push({ kind: 'burst', x: 8, z: 214, t: 0.4, dur: 1.4, size: 3 });
    state.effects.push({ kind: 'smoke', x: 22, z: 196, y: 2, t: 0.5, dur: 3, size: 2.4, color: '#c9b49a' });
    state.aim.bearing = 0.3;
    state.contract.state = 'open';
    state.gold += v.bounty;
    state.notoriety += v.notoriety;
    awardPrizeCard(state, v);
    state.mode = 'card';
  }
  state.aim.active = true;
  state.camHeading = p.heading;
  return state.mode;
}

function tracer(from, to, t, color) {
  return { kind: 'tracer', from, to, t, dur: 1.05, color };
}
