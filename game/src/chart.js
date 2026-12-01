// Isla Marrow's chart: the corner minimap and the full Nine Seas sheet. The map is a working
// instrument, not decoration — the survey percentage, the marked prize, the contract and the
// wyrm's lair are all read from the same world the ship sails.

import { clamp, hashNoise } from './util.js';

const INK = '#3c2a1c';
const PARCH = '#e2cda4';

function fit(world, w, h, pad = 26) {
  const bounds = world.bounds;
  const sx = (w - pad * 2) / (bounds * 2);
  const sz = (h - pad * 2) / (bounds * 2);
  const s = Math.min(sx, sz);
  const ox = w / 2 - bounds * s;
  const oz = h / 2 - bounds * s;
  return {
    x: (wx) => ox + (wx + bounds) * s,
    z: (wz) => oz + (wz + bounds) * s,
    px: (d) => d * s,
    s,
  };
}

export function drawMinimap(ctx, state, w, h) {
  const m = fit({ bounds: 330 }, w, h, 10);
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#132b35');
  bg.addColorStop(1, '#08171e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // survey grid
  ctx.strokeStyle = 'rgba(226,205,164,0.1)';
  ctx.lineWidth = 0.6;
  for (let i = 0; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo((w / 6) * i, 0);
    ctx.lineTo((w / 6) * i, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, (h / 6) * i);
    ctx.lineTo(w, (h / 6) * i);
    ctx.stroke();
  }

  for (const island of state.world.islands) {
    const x = m.x(island.x);
    const y = m.z(island.z);
    const r = Math.max(3, island.radius * m.s * 1.7);
    if (!island.discovered) {
      ctx.strokeStyle = 'rgba(226,205,164,0.22)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fillStyle = island.port ? 'rgba(226,205,164,0.5)' : 'rgba(192,173,138,0.3)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,205,164,0.7)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    if (island.port) {
      ctx.fillStyle = '#ffcf7e';
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // contract mark
  const target = state.ships.find((s) => s.id === 'vigilant' && s.alive);
  if (target) {
    const x = m.x(target.x);
    const y = m.z(target.z);
    ctx.strokeStyle = '#ffd06f';
    ctx.lineWidth = 1.2;
    star(ctx, x, y, 5, 5.4, 2.4);
    ctx.stroke();
  }
  for (const ship of state.ships) {
    if (!ship.alive || ship.id === 'vigilant') continue;
    const x = m.x(ship.x);
    const y = m.z(ship.z);
    ctx.fillStyle = '#e8755f';
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  if (state.boss) {
    const x = m.x(state.boss.x);
    const y = m.z(state.boss.z);
    const g = ctx.createRadialGradient(x, y, 0.5, x, y, 12);
    g.addColorStop(0, 'rgba(255,140,60,0.95)');
    g.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 12, y - 12, 24, 24);
  }

  // player
  const px = m.x(state.player.x);
  const py = m.z(state.player.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-state.player.heading);
  ctx.fillStyle = '#ffe9b6';
  ctx.strokeStyle = '#1a2630';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -6.5);
  ctx.lineTo(4.2, 4.8);
  ctx.lineTo(0, 2.6);
  ctx.lineTo(-4.2, 4.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // elegant inner frame
  ctx.strokeStyle = 'rgba(232,180,90,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
  ctx.strokeStyle = 'rgba(232,180,90,0.2)';
  ctx.strokeRect(5.5, 5.5, w - 11, h - 11);
}

export function drawFullChart(ctx, state, w, h) {
  ctx.clearRect(0, 0, w, h);
  const paper = ctx.createLinearGradient(0, 0, w, h);
  paper.addColorStop(0, '#ead8b4');
  paper.addColorStop(0.5, PARCH);
  paper.addColorStop(1, '#cdb083');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);

  // paper age: blotches and fibres
  for (let i = 0; i < 70; i++) {
    const x = hashNoise(i, 3) * w;
    const y = hashNoise(i, 4) * h;
    const r = 8 + hashNoise(i, 5) * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = hashNoise(i, 6) > 0.55;
    g.addColorStop(0, dark ? 'rgba(112,80,44,0.05)' : 'rgba(255,247,224,0.08)');
    g.addColorStop(1, 'rgba(112,80,44,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const pad = 34;
  const m = fit(state.world, w, h, pad);
  const left = m.x(-state.world.bounds);
  const right = m.x(state.world.bounds);
  const top = m.z(-state.world.bounds);
  const bottom = m.z(state.world.bounds);

  // neatline and graticule
  ctx.strokeStyle = 'rgba(60,42,28,0.65)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(left, top, right - left, bottom - top);
  ctx.strokeStyle = 'rgba(60,42,28,0.18)';
  ctx.lineWidth = 0.6;
  for (let i = 1; i < 8; i++) {
    const x = left + ((right - left) / 8) * i;
    const y = top + ((bottom - top) / 8) * i;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(60,42,28,0.6)';
  ctx.font = '600 9px Georgia, serif';
  ctx.textAlign = 'center';
  for (let i = 0; i < 8; i++) {
    ctx.fillText(String.fromCharCode(65 + i), left + ((right - left) / 8) * (i + 0.5), top - 8);
    ctx.textAlign = 'left';
    ctx.fillText(String(i + 1), left - 14, top + ((bottom - top) / 8) * (i + 0.5) + 3);
    ctx.textAlign = 'center';
  }

  // sea names
  ctx.save();
  for (const sea of state.world.seas) {
    const x = m.x(sea.x);
    const y = m.z(sea.z);
    ctx.fillStyle = 'rgba(62,52,44,0.34)';
    ctx.font = 'italic 600 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(sea.name, x, y);
    ctx.font = 'italic 10px Georgia, serif';
    ctx.fillStyle = 'rgba(62,52,44,0.2)';
    ctx.fillText('· · ·', x, y + 12);
  }
  ctx.restore();

  // trade routes between surveyed ports
  const found = state.world.islands.filter((i) => i.discovered);
  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = 'rgba(120,70,40,0.4)';
  ctx.lineWidth = 1;
  for (const [a, b] of state.world.routes) {
    const ia = state.world.islands.find((i) => i.id === a);
    const ib = state.world.islands.find((i) => i.id === b);
    if (!ia?.discovered || !ib?.discovered) continue;
    ctx.beginPath();
    ctx.moveTo(m.x(ia.x), m.z(ia.z));
    ctx.lineTo(m.x(ib.x), m.z(ib.z));
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // islands
  for (const island of state.world.islands) {
    drawChartIsland(ctx, state, island, m);
  }

  // the lair
  const lair = state.world.bossLair;
  const lx = m.x(lair.x);
  const ly = m.z(lair.z);
  const lairGlow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 58);
  lairGlow.addColorStop(0, 'rgba(170,54,26,0.5)');
  lairGlow.addColorStop(0.5, 'rgba(170,54,26,0.14)');
  lairGlow.addColorStop(1, 'rgba(170,54,26,0)');
  ctx.fillStyle = lairGlow;
  ctx.fillRect(lx - 58, ly - 58, 116, 116);
  ctx.strokeStyle = 'rgba(138,42,22,0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(lx, ly, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(120,36,20,0.9)';
  ctx.font = '700 9px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('THE CINDERWYRM', lx, ly - 22);
  ctx.font = 'italic 8px Georgia, serif';
  ctx.fillText(state.boss ? 'RISEN' : 'SLEEPS BELOW', lx, ly + 30);

  // marked prize
  const vigil = state.ships.find((s) => s.id === 'vigilant' && s.alive);
  if (vigil) {
    const vx = m.x(vigil.x);
    const vy = m.z(vigil.z);
    ctx.strokeStyle = 'rgba(112,62,20,0.9)';
    ctx.lineWidth = 1.4;
    star(ctx, vx, vy, 5, 8, 3.4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(92,50,18,0.95)';
    ctx.font = '700 8px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('HMS VIGILANT · MARKED PRIZE', vx + 12, vy + 3);
  }

  // the player's track and ship
  const px = m.x(state.player.x);
  const py = m.z(state.player.z);
  ctx.save();
  ctx.strokeStyle = 'rgba(150,46,32,0.55)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(px, py);
  const fx = Math.sin(state.player.heading);
  const fz = Math.cos(state.player.heading);
  ctx.lineTo(px + fx * 34, py + fz * 34);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.translate(px, py);
  ctx.rotate(-state.player.heading);
  ctx.fillStyle = '#7c2b1d';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.4, 6);
  ctx.lineTo(0, 3.6);
  ctx.lineTo(-5.4, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(70,36,20,0.95)';
  ctx.font = '700 9px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('EMBERCHART', px + 10, py - 8);

  // compass rose and scale
  drawCompassRose(ctx, right - 52, top + 54, 34);
  ctx.strokeStyle = 'rgba(60,42,28,0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left + 18, bottom - 22);
  ctx.lineTo(left + 18 + (right - left) * 0.16, bottom - 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(left + 18, bottom - 26);
  ctx.lineTo(left + 18, bottom - 18);
  ctx.moveTo(left + 18 + (right - left) * 0.16, bottom - 26);
  ctx.lineTo(left + 18 + (right - left) * 0.16, bottom - 18);
  ctx.stroke();
  ctx.fillStyle = 'rgba(60,42,28,0.8)';
  ctx.font = '600 8px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('40 LEAGUES', left + 18 + (right - left) * 0.08, bottom - 10);

  // title cartouche
  ctx.fillStyle = 'rgba(240,224,190,0.88)';
  ctx.strokeStyle = 'rgba(60,42,28,0.6)';
  ctx.lineWidth = 1.2;
  const cw = 250;
  const ch = 54;
  ctx.fillRect(left + 18, top + 18, cw, ch);
  ctx.strokeRect(left + 18, top + 18, cw, ch);
  ctx.strokeRect(left + 22, top + 22, cw - 8, ch - 8);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = '700 17px Georgia, serif';
  ctx.fillText('THE NINE SEAS', left + 18 + cw / 2, top + 41);
  ctx.font = 'italic 10px Georgia, serif';
  ctx.fillText('charted by Capt. Isla Marrow · brig EMBERCHART', left + 18 + cw / 2, top + 58);

  // survey stamp
  ctx.save();
  ctx.translate(right - 118, bottom - 62);
  ctx.rotate(-0.06);
  ctx.strokeStyle = 'rgba(122,44,30,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-62, -30, 124, 60);
  ctx.fillStyle = 'rgba(122,44,30,0.68)';
  ctx.textAlign = 'center';
  ctx.font = '700 10px Georgia, serif';
  ctx.fillText('SURVEYED', 0, -10);
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText(`${state.chart}%`, 0, 16);
  ctx.restore();

  // weathered edge
  ctx.strokeStyle = 'rgba(60,42,28,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, h - 16);
}

function drawChartIsland(ctx, state, island, m) {
  const x = m.x(island.x);
  const y = m.z(island.z);
  const r = island.radius * m.s;
  if (!island.discovered) {
    ctx.strokeStyle = 'rgba(90,70,50,0.18)';
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(90,70,50,0.28)';
    ctx.font = 'italic 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('uncharted', x, y + 3);
    return;
  }
  // coast: two rings with hatching
  for (let ring = 0; ring < 2; ring++) {
    ctx.beginPath();
    for (let i = 0; i < island.ridge.length; i++) {
      const rr = island.ridge[i];
      const a = rr.a;
      const rad = r * rr.rr * (ring === 0 ? 1 : 0.55);
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad * 0.82;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (ring === 0) {
      ctx.fillStyle = 'rgba(146,116,72,0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,42,28,0.72)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(60,42,28,0.32)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }
  // little hills
  ctx.strokeStyle = 'rgba(60,42,28,0.4)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.8 + island.seed;
    const hx = x + Math.cos(a) * r * 0.3;
    const hy = y + Math.sin(a) * r * 0.24;
    ctx.beginPath();
    ctx.arc(hx, hy, r * 0.18, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
  // name and port
  ctx.fillStyle = 'rgba(52,36,24,0.95)';
  ctx.font = '700 9px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(island.name, x, y - r * 0.95 - 5);
  if (island.port) {
    ctx.fillStyle = 'rgba(122,54,26,0.95)';
    ctx.beginPath();
    star(ctx, x + r * 0.55, y - r * 0.2, 4, 4.2, 1.8);
    ctx.fill();
    ctx.font = 'italic 7px Georgia, serif';
    ctx.fillText(island.port.shipyard ? 'PORT · YARD' : 'PORT', x, y + r * 0.95 + 11);
  } else {
    ctx.font = 'italic 7px Georgia, serif';
    ctx.fillText('uncharted water', x, y + r * 0.95 + 9);
  }
}

export function drawCompassRose(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(60,42,28,0.6)';
  ctx.fillStyle = 'rgba(60,42,28,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.05);
    ctx.lineTo(r * 0.28, 0);
    ctx.lineTo(0, i % 2 === 0 ? -r * 0.9 : -r * 0.55);
    ctx.lineTo(-r * 0.28, 0);
    ctx.closePath();
    if (i % 2 === 0) {
      ctx.fill();
    } else {
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(60,42,28,0.8)';
  ctx.font = '700 8px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -r - 3);
  ctx.restore();
}

function star(ctx, x, y, points, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function chartLabel(state) {
  const found = state.world.islands.filter((i) => i.discovered).length;
  return `${state.chart}% · ${found}/${state.world.islands.length} ISLANDS`;
}
