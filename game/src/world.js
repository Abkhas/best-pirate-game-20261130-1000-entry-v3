// The Nine Seas: a hand-laid chart of ten islands, five harbours, drift crates and the
// water where the Cinderwyrm sleeps. Coordinates are world units (roughly yards at this scale),
// north is +z and east is +x. The layout is curated so the opening view holds two ports,
// three sails and a pickup inside one sunset frame.

import { hashNoise, mulberry32 } from './util.js';

const SEA_NAMES = [
  { name: 'LANTERN SEA', x: 0, z: 40 },
  { name: 'THE LONG SIGH', x: -165, z: 80 },
  { name: 'COPPER DEEP', x: 165, z: -70 },
  { name: "WIDOW'S SHALLOWS", x: -55, z: -185 },
  { name: 'NINEFOLD STRAIT', x: 74, z: 165 },
  { name: 'ASHEN BIGHT', x: 175, z: 215 },
  { name: "SAINT MARROW'S FRET", x: -200, z: 240 },
  { name: "GULL'S WAKE", x: 235, z: 68 },
  { name: 'EMBER REACH', x: -20, z: -280 },
];

function island(id, name, x, z, radius, height, port, seed) {
  const ridge = [];
  const steps = 26;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ridge.push({
      a,
      rr: 0.78 + 0.3 * hashNoise(seed + i * 1.7, seed * 0.5),
      hh: 0.5 + 0.5 * hashNoise(seed + i * 2.9, 4.2),
    });
  }
  const trees = [];
  const rand = mulberry32(seed * 7717);
  for (let i = 0; i < 9; i++) {
    trees.push({
      a: rand() * Math.PI * 2,
      rr: 0.36 + rand() * 0.5,
      h: 0.45 + rand() * 0.45,
    });
  }
  return { id, name, x, z, radius, height, seed, ridge, trees, port, discovered: false };
}

const PORTS = {
  morrow: {
    name: 'MORROW QUAY', island: 'morrow', x: -58, z: 150,
    dock: { x: -58, z: 120 }, marketSeed: 1.3,
    bias: { rum: 0.82, powder: 1.16, silk: 1.28, spice: 0.94 },
    shipyard: true, colour: '#f4a340',
  },
  lantern: {
    name: 'LANTERN REACH', island: 'lantern', x: 68, z: 190,
    dock: { x: 68, z: 162 }, marketSeed: 2.7,
    bias: { rum: 1.22, powder: 0.86, silk: 0.95, spice: 1.3 },
    shipyard: true, colour: '#ffb45c',
  },
  ashen: {
    name: 'ASHEN HARBOUR', island: 'ashen', x: -52, z: -150,
    dock: { x: -52, z: -118 }, marketSeed: 4.1,
    bias: { rum: 1.05, powder: 0.72, silk: 1.2, spice: 0.88 },
    shipyard: true, colour: '#e8794a',
  },
  copper: {
    name: 'COPPERHOOK', island: 'copper', x: 150, z: -70,
    dock: { x: 150, z: -44 }, marketSeed: 5.9,
    bias: { rum: 0.9, powder: 1.09, silk: 0.78, spice: 1.14 },
    shipyard: true, colour: '#f0bd70',
  },
  gull: {
    name: "GULL'S WAKE ROADSTEAD", island: 'gullrock', x: 206, z: 42,
    dock: { x: 206, z: 16 }, marketSeed: 7.4,
    bias: { rum: 1.34, powder: 1.12, silk: 1.04, spice: 0.76 },
    shipyard: false, colour: '#ffcf86',
  },
};

export function createWorld(seed = 7) {
  const islands = [
    island('morrow', 'MORROW QUAY', -58, 150, 31, 17, PORTS.morrow, 11),
    island('lantern', 'LANTERN REACH', 68, 190, 27, 13, PORTS.lantern, 23),
    island('ashen', 'ASHEN HARBOUR', -52, -150, 34, 20, PORTS.ashen, 31),
    island('copper', 'COPPERHOOK', 150, -70, 29, 15, PORTS.copper, 43),
    island('gullrock', "GULL'S WAKE", 206, 42, 21, 11, PORTS.gull, 57),
    island('widow', 'WIDOW ROCK', -196, 220, 40, 23, null, 61),
    island('ember', 'EMBER ISLE', 36, 250, 31, 17, null, 71),
    island('saints', "SAINT'S REST", -240, -60, 26, 18, null, 83),
    island('ninefold', 'NINEFOLD CAYS', 90, -250, 44, 24, null, 97),
    island('hollow', 'HOLLOW KEY', -150, 330, 20, 10, null, 101),
  ];
  const ports = islands.filter((i) => i.port).map((i) => {
    const p = i.port;
    return p;
  });
  const pickups = [
    { id: 'crate-1', x: 12, z: 30, gold: 45, ammo: 'round', drift: 0.4 },
    { id: 'crate-2', x: -34, z: 152, gold: 60, ammo: 'chain', drift: 1.9 },
    { id: 'crate-3', x: 122, z: -18, gold: 35, ammo: 'grape', drift: 3.2 },
    { id: 'crate-4', x: 44, z: -132, gold: 80, ammo: 'round', drift: 4.7 },
    { id: 'crate-5', x: -108, z: 18, gold: 55, ammo: 'chain', drift: 5.5 },
  ];
  return {
    seed,
    seas: SEA_NAMES,
    islands,
    ports,
    pickups,
    bounds: 470,
    start: { x: 0, z: 0, heading: 0.02 },
    bossLair: { x: -20, z: -286 },
    routes: [
      ['morrow', 'lantern'], ['morrow', 'ashen'], ['ashen', 'copper'],
      ['copper', 'gullrock'], ['lantern', 'gullrock'], ['ashen', 'ninefold'],
      ['morrow', 'saints'], ['lantern', 'ember'],
    ],
  };
}

export function islandById(world, id) {
  return world.islands.find((i) => i.id === id) ?? null;
}
