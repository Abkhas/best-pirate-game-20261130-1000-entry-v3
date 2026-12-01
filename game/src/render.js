// The eye of the game: a perspective camera over a sunset sea. Every object is drawn from
// world coordinates through the same projection, so the cannon arc really is the water the
// guns cover. Ships are built from a hull profile, masts and billowing canvas; islands from
// their own ridges; the Cinderwyrm from its trail.

import { AMMO, gunSolution, hullSpeed } from './config.js';
import { hashNoise, headingVec, clamp, lerp, angleDelta } from './util.js';

const SKY = {
  top: '#1b1533',
  high: '#40264a',
  mid: '#7a3c4d',
  low: '#c85f42',
  glow: '#ffc074',
  seaFar: '#b46a52',
  seaMid: '#1d4650',
  seaNear: '#071c26',
};

export function buildCamera(w, h, state) {
  const p = state.player;
  const camH = state.camHeading;
  const fwd = headingVec(camH);
  const side = { x: Math.cos(camH), z: -Math.sin(camH) };
  const eye = {
    x: p.x - fwd.x * 21 + side.x * 8.5,
    y: 12.5 + Math.sin(state.time * 0.8) * 0.18,
    z: p.z - fwd.z * 21 + side.z * 8.5,
  };
  const look = { x: p.x + fwd.x * 42, y: 0.1, z: p.z + fwd.z * 42 };
  const d = { x: look.x - eye.x, y: look.y - eye.y, z: look.z - eye.z };
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  const f = { x: d.x / len, y: d.y / len, z: d.z / len };
  let r = { x: f.z, y: 0, z: -f.x };
  const rl = Math.hypot(r.x, r.z) || 1;
  r = { x: r.x / rl, y: 0, z: r.z / rl };
  // up = forward × right (the other order points the whole sea at the floor)
  const u = {
    x: f.y * r.z - f.z * r.y,
    y: f.z * r.x - f.x * r.z,
    z: f.x * r.y - f.y * r.x,
  };
  const focal = h / 2 / Math.tan((58 * Math.PI) / 180 / 2);

  const cam = {
    w, h, focal, eye, f, r, u, horizonY: h / 2,
    project(px, py, pz) {
      const dx = px - eye.x;
      const dy = py - eye.y;
      const dz = pz - eye.z;
      const zc = dx * f.x + dy * f.y + dz * f.z;
      if (zc < 0.6) return { x: 0, y: 0, z: zc, s: 0, visible: false };
      const s = focal / zc;
      const xc = dx * r.x + dy * r.y + dz * r.z;
      const yc = dx * u.x + dy * u.y + dz * u.z;
      return { x: w / 2 + xc * s, y: h / 2 - yc * s, z: zc, s, visible: true, xc, yc };
    },
    projectPoint(pt) {
      return cam.project(pt.x, pt.y ?? 0, pt.z);
    },
    /** Screen point to a direction on the water plane (used to aim with the mouse). */
    unprojectToSea(sx, sy) {
      const nx = (sx - w / 2) / focal;
      const ny = -(sy - h / 2) / focal;
      const dir = {
        x: f.x + r.x * nx + u.x * ny,
        y: f.y + r.y * nx + u.y * ny,
        z: f.z + r.z * nx + u.z * ny,
      };
      if (dir.y > -0.012) return null;
      const t = -eye.y / dir.y;
      if (t <= 0 || t > 900) return null;
      return { x: eye.x + dir.x * t, z: eye.z + dir.z * t, t };
    },
  };
  cam.sun = cam.project(eye.x + Math.sin(-0.3) * 9000, 160, eye.z + Math.cos(-0.3) * 9000);
  // The horizon is the projection of a horizontal ray straight ahead: no pitch guesswork.
  const hl = Math.hypot(f.x, f.z) || 1;
  cam.horizonY = cam.project(eye.x + (f.x / hl) * 8000, eye.y, eye.z + (f.z / hl) * 8000).y ?? h / 2;
  return cam;
}

export function renderScene(ctx, state, cam) {
  const { w, h } = cam;
  ctx.save();
  if (state.camShake > 0.2) {
    ctx.translate(
      Math.sin(state.time * 90) * state.camShake * 0.35,
      Math.cos(state.time * 77) * state.camShake * 0.25,
    );
  }
  drawSky(ctx, cam, state);
  drawStorm(ctx, cam, state);
  drawSea(ctx, cam, state);
  drawCrests(ctx, cam, state);
  drawAimSector(ctx, cam, state);
  drawBossGlow(ctx, cam, state);

  const items = [];
  for (const island of state.world.islands) {
    const d = Math.hypot(island.x - cam.eye.x, island.z - cam.eye.z);
    if (d < 760) items.push({ d, kind: 'island', obj: island });
  }
  for (const ship of state.ships) {
    if (!ship.alive) continue;
    const d = Math.hypot(ship.x - cam.eye.x, ship.z - cam.eye.z);
    // a sail filling the lens is worse than a ship briefly out of shot
    if (d > 9 && d < 520) items.push({ d, kind: 'ship', obj: ship });
  }
  for (const item of state.pickups) {
    if (item.taken) continue;
    const d = Math.hypot(item.x - cam.eye.x, item.z - cam.eye.z);
    if (d < 300) items.push({ d, kind: 'pickup', obj: item });
  }
  if (state.boss) items.push({ d: Math.hypot(state.boss.x - cam.eye.x, state.boss.z - cam.eye.z), kind: 'boss', obj: state.boss });
  items.push({ d: 16, kind: 'player', obj: state.player });
  items.sort((a, b) => b.d - a.d);

  for (const item of items) {
    if (item.kind === 'island') drawIsland(ctx, cam, state, item.obj);
    else if (item.kind === 'ship') drawShip(ctx, cam, state, item.obj, false);
    else if (item.kind === 'player') drawShip(ctx, cam, state, state.player, true);
    else if (item.kind === 'pickup') drawPickup(ctx, cam, state, item.obj);
    else if (item.kind === 'boss') drawBoss(ctx, cam, state, item.obj);
  }

  drawAimArc(ctx, cam, state);
  drawEffects(ctx, cam, state);
  drawFloats(ctx, cam, state);
  drawVignette(ctx, w, h);
  ctx.restore();
}

// ---- sky and sea -------------------------------------------------------------------------

function drawSky(ctx, cam, state) {
  const { w, h, horizonY } = cam;
  const skyBottom = clamp(horizonY, 0, h);
  const g = ctx.createLinearGradient(0, 0, 0, skyBottom);
  g.addColorStop(0, SKY.top);
  g.addColorStop(0.42, SKY.high);
  g.addColorStop(0.72, SKY.mid);
  g.addColorStop(0.92, SKY.low);
  g.addColorStop(1, SKY.glow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, Math.max(0, skyBottom));

  // stars in the cooling upper sky
  for (let i = 0; i < 40; i++) {
    const x = hashNoise(i, 1) * w;
    const y = hashNoise(i, 2) * skyBottom * 0.45;
    ctx.globalAlpha = 0.15 + hashNoise(i, 3) * 0.5 * (1 - y / (skyBottom * 0.5));
    ctx.fillStyle = '#f8e9d2';
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  ctx.globalAlpha = 1;

  // the low sun and its bloom
  const sun = cam.sun;
  if (sun.visible) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 240);
    glow.addColorStop(0, 'rgba(255,224,150,0.95)');
    glow.addColorStop(0.22, 'rgba(255,171,92,0.44)');
    glow.addColorStop(0.55, 'rgba(220,102,67,0.16)');
    glow.addColorStop(1, 'rgba(220,102,67,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - 260, Math.max(0, sun.y - 260), 520, 520);
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 26, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe3a2';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
  }

  // long, torn clouds with ember undersides
  for (let i = 0; i < 9; i++) {
    const cy = skyBottom * (0.18 + hashNoise(i, 7) * 0.62);
    const cx = w * hashNoise(i, 8) - 60;
    const cw = w * (0.12 + hashNoise(i, 9) * 0.3);
    const ch = 4 + hashNoise(i, 10) * 10;
    const grad = ctx.createLinearGradient(0, cy - ch, 0, cy + ch);
    grad.addColorStop(0, 'rgba(46,28,50,0.55)');
    grad.addColorStop(0.65, 'rgba(120,60,64,0.35)');
    grad.addColorStop(1, 'rgba(255,152,92,0.25)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx + cw / 2, cy, cw / 2, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // birds
  ctx.strokeStyle = 'rgba(30,18,28,0.75)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 7; i++) {
    const bx = w * (0.22 + hashNoise(i, 21) * 0.6);
    const by = skyBottom * (0.16 + hashNoise(i, 22) * 0.28);
    const flap = Math.sin(state.time * 2 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(bx - 5, by + flap);
    ctx.quadraticCurveTo(bx - 2, by - 3, bx, by);
    ctx.quadraticCurveTo(bx + 2, by - 3, bx + 5, by + flap);
    ctx.stroke();
  }

  // horizon haze
  const haze = ctx.createLinearGradient(0, skyBottom - 70, 0, skyBottom + 6);
  haze.addColorStop(0, 'rgba(255,190,120,0)');
  haze.addColorStop(0.7, 'rgba(255,186,116,0.28)');
  haze.addColorStop(1, 'rgba(255,210,150,0.65)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, Math.max(0, skyBottom - 70), w, 76);
}

// The RUN shot alone sails under a storm sheet: heavy cloud and a single bolt.
function drawStorm(ctx, cam, state) {
  if (state.shotMode !== 'run') return;
  const { w, h, horizonY } = cam;
  const bottom = clamp(horizonY, 0, h);
  const sheet = ctx.createLinearGradient(0, 0, 0, bottom);
  sheet.addColorStop(0, 'rgba(10,12,20,0.92)');
  sheet.addColorStop(0.55, 'rgba(26,22,36,0.72)');
  sheet.addColorStop(1, 'rgba(58,36,48,0.3)');
  ctx.fillStyle = sheet;
  ctx.fillRect(0, 0, w, bottom);
  for (let i = 0; i < 7; i++) {
    const cx = w * (0.08 + i * 0.145) + Math.sin(state.time * 0.25 + i) * 18;
    const cy = bottom * (0.16 + hashNoise(i, 61) * 0.42);
    const rw = w * (0.11 + hashNoise(i, 62) * 0.09);
    const rh = bottom * (0.09 + hashNoise(i, 63) * 0.07);
    const cg = ctx.createLinearGradient(0, cy - rh, 0, cy + rh);
    cg.addColorStop(0, 'rgba(8,10,16,0.92)');
    cg.addColorStop(1, 'rgba(52,32,44,0.24)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const x0 = w * 0.52;
  const y0 = bottom * 0.08;
  ctx.save();
  ctx.globalAlpha = 0.78 + Math.sin(state.time * 3) * 0.2;
  ctx.shadowColor = 'rgba(190,220,255,0.95)';
  ctx.shadowBlur = 24;
  ctx.strokeStyle = 'rgba(226,238,255,0.95)';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 - 14, y0 + bottom * 0.16);
  ctx.lineTo(x0 + 6, y0 + bottom * 0.19);
  ctx.lineTo(x0 - 22, y0 + bottom * 0.42);
  ctx.lineTo(x0 - 2, y0 + bottom * 0.44);
  ctx.lineTo(x0 - 30, y0 + bottom * 0.72);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();
}

function drawSea(ctx, cam, state) {
  const { w, h, horizonY } = cam;
  const top = Math.max(0, horizonY);
  const g = ctx.createLinearGradient(0, top, 0, h);
  g.addColorStop(0, SKY.seaFar);
  g.addColorStop(0.06, '#8b5147');
  g.addColorStop(0.22, '#2f5257');
  g.addColorStop(0.6, SKY.seaMid);
  g.addColorStop(1, SKY.seaNear);
  ctx.fillStyle = g;
  ctx.fillRect(0, top, w, h - top);

  // the sun's road across the water
  const sun = cam.sun;
  if (sun.visible) {
    const grad = ctx.createLinearGradient(sun.x, top, sun.x, h);
    grad.addColorStop(0, 'rgba(255,201,126,0.5)');
    grad.addColorStop(0.4, 'rgba(255,157,92,0.16)');
    grad.addColorStop(1, 'rgba(255,157,92,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sun.x - 18, top);
    ctx.lineTo(sun.x + 18, top);
    ctx.lineTo(sun.x + 150, h);
    ctx.lineTo(sun.x - 150, h);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 90; i++) {
      const t = hashNoise(i, 31);
      const y = top + Math.pow(t, 1.8) * (h - top);
      const spread = 14 + t * 150;
      const x = sun.x + (hashNoise(i, 32) - 0.5) * spread * 2;
      const len = 2 + t * 26;
      ctx.globalAlpha = 0.12 + t * 0.5;
      ctx.fillStyle = i % 3 === 0 ? '#ffdf9f' : '#ff9f63';
      ctx.fillRect(x, y, len, Math.max(1, t * 2.4));
    }
    ctx.globalAlpha = 1;
  }
}

function drawCrests(ctx, cam, state) {
  const { horizonY } = cam;
  ctx.lineCap = 'round';
  for (let iz = 0; iz < 20; iz++) {
    for (let ix = -7; ix <= 7; ix++) {
      const cz = 8 + iz * 15 + (hashNoise(ix + 11, iz + 3) - 0.5) * 10;
      const cx = ix * 15 + (hashNoise(iz + 7, ix + 19) - 0.5) * 12 + Math.sin(state.time * 0.6 + iz) * 1.4;
      const pt = projectLocal(cam, cx, 0.05, cz);
      if (!pt.visible || pt.y < horizonY - 1) continue;
      const fade = 1 - iz / 21;
      const len = 3 + iz * 1.35;
      const phase = Math.sin(state.time * 1.6 + ix * 0.9 + iz * 1.4);
      const alpha = (0.05 + 0.2 * fade) * (0.55 + phase * 0.45);
      ctx.strokeStyle = `rgba(255,203,152,${alpha})`;
      ctx.lineWidth = Math.max(0.7, 0.5 + iz * 0.09);
      ctx.beginPath();
      ctx.moveTo(pt.x - len * 0.5, pt.y);
      ctx.quadraticCurveTo(pt.x, pt.y - 1.4 - iz * 0.12, pt.x + len * 0.5, pt.y);
      ctx.stroke();
    }
  }
  // three long swell layers rolling through the foreground. These are the sea's
  // silhouette at a glance: broad, lit crests with real height, not surface ripples.
  const sun = cam.sun;
  const swells = [
    { base: 0.58, step: 0.082, count: 6, amp: 6.2, wl: 0.0062, speed: 0.72, tint: '154,208,200', alpha: 0.44, width: 4.4 },
    { base: 0.64, step: 0.082, count: 6, amp: 4.6, wl: 0.0094, speed: 1.05, tint: '255,190,140', alpha: 0.34, width: 3.2 },
    { base: 0.7, step: 0.082, count: 6, amp: 3.2, wl: 0.0151, speed: 1.42, tint: '207,233,228', alpha: 0.38, width: 2.6 },
  ];
  for (const s of swells) {
    for (let k = 0; k < s.count; k++) {
      const y0 = cam.h * (s.base + k * s.step) + Math.sin(state.time * s.speed + k * 1.3) * 6;
      const phase = 0.68 + 0.32 * Math.sin(state.time * s.speed * 1.3 + k * 1.9);
      const crestY = (x) => y0
        + Math.sin(x * s.wl + state.time * s.speed * 1.5 + k * 1.7) * s.amp
        + Math.sin(x * s.wl * 2.7 + state.time * s.speed + k) * s.amp * 0.4;
      ctx.strokeStyle = `rgba(${s.tint},${(s.alpha * phase).toFixed(3)})`;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      for (let x = -20; x <= cam.w + 20; x += 22) {
        const yy = crestY(x);
        if (x === -20) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
      // sun glare: a bright glint riding the crest under the sun's road
      if (sun.visible) {
        const gx = sun.x + Math.sin(state.time * 0.7 + k * 1.3) * 30;
        const gy = crestY(gx);
        const gg = ctx.createLinearGradient(gx - 90, gy, gx + 90, gy);
        gg.addColorStop(0, 'rgba(255,224,159,0)');
        gg.addColorStop(0.5, `rgba(255,236,190,${(0.55 * phase).toFixed(3)})`);
        gg.addColorStop(1, 'rgba(255,224,159,0)');
        ctx.strokeStyle = gg;
        ctx.lineWidth = s.width + 1.4;
        ctx.beginPath();
        ctx.moveTo(gx - 90, gy + 3);
        ctx.quadraticCurveTo(gx, gy - 6, gx + 90, gy + 3);
        ctx.stroke();
      }
    }
  }
}

function projectLocal(cam, cx, cy, cz) {
  // camera-relative water patch: cz ahead along the view, cx across it
  const hl = Math.hypot(cam.f.x, cam.f.z) || 1;
  const fx = cam.f.x / hl;
  const fz = cam.f.z / hl;
  return cam.project(cam.eye.x + fx * cz + cam.r.x * cx, cy, cam.eye.z + fz * cz + cam.r.z * cx);
}

// ---- aiming ------------------------------------------------------------------------------

function aimMuzzle(state) {
  const p = state.player;
  const sol = gunSolution(state);
  const sideSign = state.aim.side === 'port' ? -1 : 1;
  const fwd = headingVec(p.heading);
  const right = { x: Math.cos(p.heading), z: -Math.sin(p.heading) };
  return {
    from: { x: p.x + fwd.x * 1.6 + right.x * 2.4 * sideSign, z: p.z + fwd.z * 1.6 + right.z * 2.4 * sideSign },
    to: { x: p.x + Math.sin(state.aim.bearing) * sol.range, z: p.z + Math.cos(state.aim.bearing) * sol.range },
    sol,
  };
}

function drawAimSector(ctx, cam, state) {
  if (state.mode !== 'sail' || state.card) return;
  const { sol } = aimMuzzle(state);
  const p = state.player;
  const steps = 30;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const b = state.aim.bearing - sol.halfArc + (i / steps) * sol.halfArc * 2;
    pts.push(cam.project(p.x + Math.sin(b) * sol.range, 0.06, p.z + Math.cos(b) * sol.range));
  }
  ctx.beginPath();
  const origin = cam.project(p.x, 0.06, p.z);
  if (!origin.visible) return;
  ctx.moveTo(origin.x, origin.y);
  for (const pt of pts) if (pt.visible) ctx.lineTo(pt.x, pt.y);
  ctx.closePath();
  const g = ctx.createRadialGradient(origin.x, origin.y, 6, origin.x, origin.y, Math.max(40, pts[0].visible ? Math.abs(pts[0].x - origin.x) : 200));
  g.addColorStop(0, 'rgba(255,198,96,0.2)');
  g.addColorStop(1, 'rgba(242,193,78,0.03)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,211,130,0.6)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 7]);
  ctx.stroke();
  ctx.setLineDash([]);

  // target ellipse where the shot is laid
  const target = cam.project(state.player.x + Math.sin(state.aim.bearing) * sol.range, 0.1, state.player.z + Math.cos(state.aim.bearing) * sol.range);
  if (target.visible) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,220,150,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(target.x, target.y, 16, 5.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(target.x - 22, target.y);
    ctx.lineTo(target.x - 10, target.y);
    ctx.moveTo(target.x + 10, target.y);
    ctx.lineTo(target.x + 22, target.y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,226,168,0.9)';
    ctx.font = '600 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(sol.range)} YD · ${sol.arcDeg.toFixed(1)}°`, target.x, target.y - 12);
    ctx.restore();
  }
}

function drawAimArc(ctx, cam, state) {
  if (state.mode !== 'sail' || state.card) return;
  const { from, to, sol } = aimMuzzle(state);
  const steps = 44;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = lerp(from.x, to.x, t);
    const z = lerp(from.z, to.z, t);
    const y = 2.0 + Math.sin(Math.PI * t) * (2.2 + Math.min(4.2, sol.range * 0.018));
    const pt = cam.project(x, y, z);
    if (pt.visible) pts.push(pt);
  }
  if (pts.length < 2) return;
  const draw = (width, color, alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const pt of pts) ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
  };
  draw(22, '#ff9a3d', 0.18);
  draw(12, '#ffbd5e', 0.45);
  draw(6, '#fff0c8', 1);
  // a slow pulsing bead of light along the arc
  const t = (state.time * 0.42) % 1;
  const idx = Math.min(pts.length - 1, Math.floor(t * (pts.length - 1)));
  const pt = pts[idx];
  ctx.fillStyle = 'rgba(255,240,200,0.95)';
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

// ---- islands -----------------------------------------------------------------------------

function drawIsland(ctx, cam, state, island) {
  const centre = cam.project(island.x, 0, island.z);
  if (!centre.visible) return;
  if (centre.z > 700) return;
  const ridge = island.ridge;
  const n = ridge.length;
  const basePts = [];
  const topPts = [];
  for (const r of ridge) {
    const bx = island.x + Math.cos(r.a) * island.radius * r.rr;
    const bz = island.z + Math.sin(r.a) * island.radius * r.rr;
    basePts.push(cam.project(bx, 0.2, bz));
    const hh = island.height * (0.35 + r.hh * 0.65);
    topPts.push(cam.project(bx * 0.94 + island.x * 0.06, hh, bz * 0.94 + island.z * 0.06));
  }
  const topMost = topPts.reduce((m, p) => (p.visible && p.y < m ? p.y : m), Infinity);
  const baseMost = basePts.reduce((m, p) => (p.visible && p.y > m ? p.y : m), -Infinity);
  if (baseMost < 0 && topMost > cam.h) return;

  ctx.save();
  // sea shadow at the island's foot
  const shadow = basePts.filter((p) => p.visible);
  if (shadow.length > 2) {
    ctx.beginPath();
    for (let i = 0; i < shadow.length; i++) {
      const pt = shadow[i];
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, Math.min(...shadow.map((p) => p.y)), 0, Math.max(...shadow.map((p) => p.y)) + 20);
    g.addColorStop(0, '#132830');
    g.addColorStop(1, 'rgba(10,26,32,0.2)');
    ctx.fillStyle = g;
    ctx.fill();
  }

  // the land: base ring up to the ridge line
  const all = basePts.concat(topPts.slice().reverse());
  ctx.beginPath();
  let started = false;
  for (const pt of all) {
    if (!pt.visible) continue;
    if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
    else ctx.lineTo(pt.x, pt.y);
  }
  if (!started) { ctx.restore(); return; }
  ctx.closePath();
  const minY = Math.min(...topPts.filter((p) => p.visible).map((p) => p.y));
  const maxY = Math.max(...basePts.filter((p) => p.visible).map((p) => p.y));
  const landG = ctx.createLinearGradient(0, minY, 0, maxY);
  landG.addColorStop(0, '#2a3d3b');
  landG.addColorStop(0.35, '#20332f');
  landG.addColorStop(1, '#0c1c20');
  ctx.fillStyle = landG;
  ctx.fill();

  // warm rim on the sunward silhouette
  ctx.beginPath();
  ctx.moveTo(topPts[0].x, topPts[0].y);
  for (let i = 1; i < n; i++) if (topPts[i].visible) ctx.lineTo(topPts[i].x, topPts[i].y);
  ctx.strokeStyle = 'rgba(255,168,98,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // palms on the ridge
  for (const tree of island.trees) {
    const tx = island.x + Math.cos(tree.a) * island.radius * 0.6 * tree.rr;
    const tz = island.z + Math.sin(tree.a) * island.radius * 0.6 * tree.rr;
    const foot = cam.project(tx, island.height * 0.45, tz);
    const tip = cam.project(tx, island.height * 0.45 + island.height * 0.5 * tree.h, tz);
    if (!foot.visible || !tip.visible) continue;
    const s = clamp(tip.s * 8, 2, 13);
    ctx.strokeStyle = '#0a171a';
    ctx.lineWidth = Math.max(1, s * 0.16);
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.quadraticCurveTo((foot.x + tip.x) / 2 - 2, (foot.y + tip.y) / 2, tip.x, tip.y);
    ctx.stroke();
    ctx.lineWidth = Math.max(0.8, s * 0.1);
    for (let k = 0; k < 5; k++) {
      const a = -1.9 + k * 0.5;
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.quadraticCurveTo(tip.x + Math.cos(a) * s * 0.9, tip.y + Math.sin(a) * s * 0.5, tip.x + Math.cos(a) * s * 1.5, tip.y + Math.sin(a) * s * 0.9 + s * 0.3);
      ctx.stroke();
    }
  }

  // harbour works
  if (island.port) drawPortWorks(ctx, cam, state, island);
  ctx.restore();
}

function drawPortWorks(ctx, cam, state, island) {
  const port = island.port;
  const shore = cam.project(port.dock.x, 1, port.dock.z + 16);
  if (!shore.visible) return;
  const s = shore.s;
  // stone quay
  ctx.fillStyle = '#172729';
  const quay = cam.project(port.dock.x, 0, port.dock.z + 12);
  ctx.fillRect(quay.x - 26 * quay.s, quay.y - 3 * quay.s, 52 * quay.s, 3 * quay.s);
  // warehouses
  for (let i = 0; i < 5; i++) {
    const ox = (i - 2) * 9;
    const h = 4 + hashNoise(i, island.seed) * 6;
    const foot = cam.project(port.dock.x + ox, 0.4, port.dock.z + 22 + (i % 2) * 5);
    const top = cam.project(port.dock.x + ox, h, port.dock.z + 22 + (i % 2) * 5);
    if (!foot.visible || !top.visible) continue;
    const wpx = 7 * foot.s;
    ctx.fillStyle = i % 2 ? '#212f2c' : '#1a2827';
    ctx.fillRect(foot.x - wpx / 2, top.y, wpx, foot.y - top.y);
    // roof
    ctx.beginPath();
    ctx.moveTo(foot.x - wpx * 0.62, top.y);
    ctx.lineTo(foot.x, top.y - wpx * 0.3);
    ctx.lineTo(foot.x + wpx * 0.62, top.y);
    ctx.closePath();
    ctx.fillStyle = '#132021';
    ctx.fill();
    // lantern-lit windows
    const rows = 2;
    for (let wy = 0; wy < rows; wy++) {
      for (let wx = -1; wx <= 1; wx++) {
        ctx.fillStyle = hashNoise(i * 5 + wx, wy + island.seed) > 0.35 ? 'rgba(255,190,105,0.92)' : 'rgba(72,54,38,0.6)';
        ctx.fillRect(foot.x + wx * wpx * 0.26 - wpx * 0.05, top.y + (foot.y - top.y) * (0.28 + wy * 0.34), Math.max(1.4, wpx * 0.1), Math.max(1.6, (foot.y - top.y) * 0.12));
      }
    }
  }
  // lighthouse
  const lhFoot = cam.project(port.dock.x + 26, 0.4, port.dock.z + 12);
  const lhTop = cam.project(port.dock.x + 26, 22, port.dock.z + 12);
  if (lhFoot.visible && lhTop.visible) {
    ctx.fillStyle = '#e8dcc2';
    ctx.beginPath();
    ctx.moveTo(lhFoot.x - 2.2 * lhFoot.s, lhFoot.y);
    ctx.lineTo(lhTop.x - 1.3 * lhTop.s, lhTop.y);
    ctx.lineTo(lhTop.x + 1.3 * lhTop.s, lhTop.y);
    ctx.lineTo(lhFoot.x + 2.2 * lhFoot.s, lhFoot.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c0533a';
    ctx.fillRect(lhTop.x - 1.8 * lhTop.s, lhTop.y + (lhFoot.y - lhTop.y) * 0.18, 3.6 * lhTop.s, 3);
    const lamp = cam.project(port.dock.x + 26, 24, port.dock.z + 12);
    if (lamp.visible) {
      const glow = ctx.createRadialGradient(lamp.x, lamp.y, 1, lamp.x, lamp.y, 22);
      glow.addColorStop(0, 'rgba(255,231,170,0.95)');
      glow.addColorStop(0.25, 'rgba(255,190,100,0.5)');
      glow.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lamp.x - 24, lamp.y - 24, 48, 48);
    }
  }
  // harbour label
  const label = cam.project(island.x, island.height * 1.15 + 10, island.z);
  if (label.visible && label.z < 270) {
    ctx.textAlign = 'center';
    ctx.font = '600 11px Georgia, serif';
    ctx.fillStyle = 'rgba(255,228,180,0.9)';
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 5;
    ctx.fillText(island.name, label.x, label.y);
    ctx.font = '600 8px Georgia, serif';
    ctx.fillStyle = 'rgba(255,183,102,0.95)';
    ctx.fillText('PORT', label.x, label.y + 11);
    ctx.shadowBlur = 0;
  }
}

// ---- ships -------------------------------------------------------------------------------

const PALETTES = {
  player: { hull: '#201417', trim: '#e8b45a', deck: '#5a3c2c', sail: '#f2e2c4', sailDark: '#c9b08a', flag: '#b3342f' },
  navy: { hull: '#16222e', trim: '#d8cba8', deck: '#3c4a52', sail: '#e9e2ce', sailDark: '#b6b6a8', flag: '#31537a' },
  ochre: { hull: '#2b2118', trim: '#d7a458', deck: '#5b4430', sail: '#e5d5b4', sailDark: '#bfa682', flag: '#c99a4a' },
};

function drawShip(ctx, cam, state, ship, isPlayer) {
  const pal = isPlayer ? PALETTES.player : PALETTES[ship.palette] ?? PALETTES.navy;
  const heading = ship.heading;
  const fwd = headingVec(heading);
  const right = { x: Math.cos(heading), z: -Math.sin(heading) };
  const L = isPlayer ? 10 : ship.id === 'vigilant' ? 8.4 : ship.id === 'merchant' ? 9.4 : 7.6;
  const B = isPlayer ? 4.4 : 3.2;
  // full heel: roll hull, deck and masts together about the ship's long axis
  const heel = isPlayer ? state.player.heel : Math.sin(heading - (state.wind?.to ?? 0)) * 0.32;
  const roll = heel * 0.34;
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const bob = Math.sin(state.time * 1.3 + (ship.x ?? 0)) * 0.18;
  const basis = (u, v, y) => {
    const lat = v * B * 0.5;
    return {
      x: ship.x + fwd.x * u * L * 0.5 + right.x * (lat * cr - y * sr),
      y: 0.35 + y + bob + lat * sr + y * (cr - 1) * 0.5,
      z: ship.z + fwd.z * u * L * 0.5 + right.z * (lat * cr - y * sr),
    };
  };
  const hullProfile = [
    [0.55, 0], [0.42, 0.4], [0.15, 0.5], [-0.3, 0.46], [-0.5, 0.32],
    [-0.55, 0], [-0.5, -0.32], [-0.3, -0.46], [0.15, -0.5], [0.42, -0.4],
  ];
  const pts = hullProfile.map(([u, v]) => cam.projectPoint(basis(u, v, 0)));
  const topPts = hullProfile.map(([u, v]) => cam.projectPoint(basis(u * 0.99, v * 0.94, 2.2)));
  if (!pts[0].visible || !pts[1].visible) return;
  const scale = pts[0].s;

  ctx.save();
  // reflection on the water
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#0a171c';
  ctx.beginPath();
  const ref = hullProfile.map(([u, v]) => cam.projectPoint(basis(u, v, 0)));
  for (let i = 0; i < ref.length; i++) {
    const pt = ref[i];
    const yy = pt.y + 1.1 * scale;
    if (i === 0) ctx.moveTo(pt.x, yy);
    else ctx.lineTo(pt.x, yy + Math.sin(i) * 2);
  }
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // wake
  if (isPlayer && ship.speed > 0.6) drawWake(ctx, cam, state, ship, fwd, right, L);

  // hull volume: the deck ring carried down to the waterline
  ctx.beginPath();
  for (let i = 0; i < topPts.length; i++) {
    if (i === 0) ctx.moveTo(topPts[i].x, topPts[i].y);
    else ctx.lineTo(topPts[i].x, topPts[i].y);
  }
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  const hullG = ctx.createLinearGradient(0, topPts[0].y, 0, pts[0].y + 2 * scale);
  hullG.addColorStop(0, '#33201a');
  hullG.addColorStop(0.4, pal.hull);
  hullG.addColorStop(1, '#08090b');
  ctx.fillStyle = hullG;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // painted sheer strake: red under gold, the brig's signature
  ctx.beginPath();
  for (let i = 0; i < topPts.length; i++) {
    if (i === 0) ctx.moveTo(topPts[i].x, topPts[i].y);
    else ctx.lineTo(topPts[i].x, topPts[i].y);
  }
  ctx.closePath();
  ctx.strokeStyle = isPlayer ? '#8e2a23' : '#22303c';
  ctx.lineWidth = Math.max(2, 0.26 * scale);
  ctx.stroke();
  if (isPlayer) {
    ctx.strokeStyle = 'rgba(232,180,90,0.9)';
    ctx.lineWidth = Math.max(1, 0.06 * scale);
    ctx.stroke();
  }

  // deck surface with planks
  ctx.beginPath();
  for (let i = 0; i < topPts.length; i++) {
    if (i === 0) ctx.moveTo(topPts[i].x, topPts[i].y);
    else ctx.lineTo(topPts[i].x, topPts[i].y);
  }
  ctx.closePath();
  const deckG = ctx.createLinearGradient(0, topPts[0].y - 3 * scale, 0, topPts[0].y + 2 * scale);
  deckG.addColorStop(0, '#8a6236');
  deckG.addColorStop(0.55, pal.deck);
  deckG.addColorStop(1, '#3a281c');
  ctx.fillStyle = deckG;
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,180,90,0.45)';
  ctx.lineWidth = Math.max(1, 0.055 * scale);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(30,18,12,0.35)';
  ctx.lineWidth = 0.7;
  for (let pi = -2; pi <= 2; pi++) {
    const a = cam.projectPoint(basis(-0.42, pi * 0.12, 2.2));
    const b = cam.projectPoint(basis(0.42, pi * 0.12, 2.2));
    if (!a.visible || !b.visible) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // gold sheer stripe
  if (isPlayer) {
    ctx.strokeStyle = pal.trim;
    ctx.lineWidth = Math.max(1, 0.1 * scale);
    ctx.beginPath();
    ctx.moveTo(pts[7].x, pts[7].y - 0.16 * scale);
    ctx.quadraticCurveTo(pts[8].x, pts[8].y - 2, pts[9].x, pts[9].y - 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y - 3);
    ctx.lineTo(pts[1].x, pts[1].y - 2);
    ctx.stroke();
  }

  // gunports
  const gunCount = isPlayer ? 5 : Math.max(4, Math.round(B * 1.5));
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < gunCount; i++) {
      const u = 0.38 - (i / (gunCount - 1)) * 0.72;
      const gp = cam.projectPoint(basis(u, side * 0.5, 1.15));
      if (!gp.visible) continue;
      const sz = Math.max(1.4, 0.26 * gp.s);
      ctx.fillStyle = '#0a0a0b';
      ctx.fillRect(gp.x - sz / 2, gp.y, sz, sz * 0.85);
      ctx.strokeStyle = isPlayer ? 'rgba(232,180,90,0.8)' : 'rgba(190,190,175,0.4)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(gp.x - sz / 2, gp.y, sz, sz * 0.85);
    }
  }

  // stern transom: the part of the brig the chase camera actually sees
  if (isPlayer) {
    const tl = cam.projectPoint(basis(-0.53, -0.44, 3.5));
    const tr = cam.projectPoint(basis(-0.53, 0.44, 3.5));
    const bl = cam.projectPoint(basis(-0.53, -0.44, 1.9));
    const br = cam.projectPoint(basis(-0.53, 0.44, 1.9));
    if (tl.visible && tr.visible && bl.visible && br.visible) {
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(tr.x, tr.y);
      ctx.lineTo(br.x, br.y);
      ctx.quadraticCurveTo((bl.x + br.x) / 2, bl.y + 2, bl.x, bl.y);
      ctx.closePath();
      ctx.fillStyle = '#3a1e19';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,180,90,0.85)';
      ctx.lineWidth = Math.max(1, 0.05 * scale);
      ctx.stroke();
      // gilt scrollwork and three warm stern windows
      ctx.strokeStyle = 'rgba(232,180,90,0.55)';
      ctx.lineWidth = Math.max(0.7, 0.025 * scale);
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y + (bl.y - tl.y) * 0.22);
      ctx.lineTo(tr.x, tr.y + (br.y - tr.y) * 0.22);
      ctx.stroke();
      for (let wi = -1; wi <= 1; wi++) {
        const wc = cam.projectPoint(basis(-0.54, wi * 0.26, 2.75));
        if (!wc.visible) continue;
        const ww = Math.max(3, 0.34 * wc.s);
        const wh = Math.max(3, 0.46 * wc.s);
        ctx.fillStyle = 'rgba(255,196,110,0.9)';
        ctx.fillRect(wc.x - ww / 2, wc.y - wh / 2, ww, wh);
        ctx.strokeStyle = 'rgba(60,32,20,0.8)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(wc.x - ww / 2, wc.y - wh / 2, ww, wh);
        ctx.beginPath();
        ctx.moveTo(wc.x, wc.y - wh / 2);
        ctx.lineTo(wc.x, wc.y + wh / 2);
        ctx.stroke();
      }
      const name = cam.projectPoint(basis(-0.55, 0, 3.25));
      if (name.visible && name.s > 12) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = `700 ${Math.max(6, Math.min(13, 0.32 * name.s))}px Georgia, serif`;
        ctx.fillStyle = 'rgba(255,218,150,0.95)';
        ctx.fillText('EMBERCHART', name.x, name.y);
        ctx.restore();
      }
      // two stern lanterns
      for (const sideSign of [-1, 1]) {
        const lamp = cam.projectPoint(basis(-0.55, sideSign * 0.48, 3.62));
        if (!lamp.visible) continue;
        const lr = Math.max(4, 0.9 * lamp.s);
        const glow = ctx.createRadialGradient(lamp.x, lamp.y, 0.5, lamp.x, lamp.y, lr);
        glow.addColorStop(0, 'rgba(255,236,182,0.95)');
        glow.addColorStop(0.28, 'rgba(255,176,88,0.45)');
        glow.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lamp.x, lamp.y, lr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffdda0';
        ctx.beginPath();
        ctx.arc(lamp.x, lamp.y, Math.max(1.2, 0.12 * lamp.s), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // masts and canvas
  const mastSpec = isPlayer
    ? [[0.4, 6.4, 2.2], [-0.02, 7.2, 2.4], [-0.46, 4.9, 1.6]]
    : [[0.38, 6.4, 1.9], [-0.05, 7.2, 2.1], [-0.46, 5.2, 1.5]];
  const windRel = Math.sin(heading - state.wind.to);
  for (let m = 0; m < mastSpec.length; m++) {
    const [u, hgt, yw] = mastSpec[m];
    const foot = cam.projectPoint(basis(u, 0, 1.5));
    const top = cam.projectPoint(basis(u, 0, hgt));
    if (!foot.visible || !top.visible) continue;
    const sTop = top.s;
    ctx.strokeStyle = '#2a1d16';
    ctx.lineWidth = Math.max(1, 0.18 * sTop);
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();

    // yards and sails
    const sailRows = [[0.06, 0.4, 0.86], [0.54, 0.78, 0.68]];
    for (const [lo, hi, wide] of sailRows) {
      const yLo = 2.4 + (hgt - 2.4) * lo;
      const yHi = 2.4 + (hgt - 2.4) * hi;
      const yl = cam.projectPoint(basis(u, -yw * wide, yLo));
      const yr = cam.projectPoint(basis(u, yw * wide, yLo));
      const tl = cam.projectPoint(basis(u, -yw * wide, yHi));
      const tr = cam.projectPoint(basis(u, yw * wide, yHi));
      const bl = cam.projectPoint(basis(u, -yw * wide * 0.9, yLo + 0.55));
      const br = cam.projectPoint(basis(u, yw * wide * 0.9, yLo + 0.55));
      if (!yl.visible || !yr.visible) continue;
      // yard arm
      ctx.strokeStyle = '#33241b';
      ctx.lineWidth = Math.max(0.8, 0.11 * yl.s);
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(tr.x, tr.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(tr.x, tr.y);
      const bulge = (windRel > 0 ? 1 : -1) * Math.min(0.5 * scale, Math.abs(windRel) * 0.4 * scale) + 1;
      ctx.quadraticCurveTo((br.x + tr.x) / 2 + bulge, (br.y + tr.y) / 2 + 2, br.x, br.y);
      ctx.lineTo(bl.x, bl.y);
      ctx.quadraticCurveTo((bl.x + tl.x) / 2 + bulge, (bl.y + tl.y) / 2 + 2, tl.x, tl.y);
      ctx.closePath();
      const sailG = ctx.createLinearGradient(0, tl.y, 0, bl.y + 2);
      sailG.addColorStop(0, '#fbf0d9');
      sailG.addColorStop(0.55, pal.sail);
      sailG.addColorStop(1, pal.sailDark);
      ctx.fillStyle = sailG;
      ctx.fill();
      ctx.strokeStyle = pal.sailDark;
      ctx.lineWidth = 0.7;
      ctx.stroke();
      // reef points
      ctx.strokeStyle = 'rgba(90,70,50,0.35)';
      ctx.beginPath();
      for (let k = 1; k < 5; k++) {
        const t = k / 5;
        ctx.moveTo(lerp(tl.x, tr.x, t), lerp(tl.y, tr.y, t));
        ctx.lineTo(lerp(bl.x, br.x, t), lerp(bl.y, br.y, t));
      }
      ctx.stroke();
      if (isPlayer) {
        // the Emberchart's red recognition band
        const bandY = 0.78;
        const l1 = { x: lerp(tl.x, bl.x, bandY), y: lerp(tl.y, bl.y, bandY) };
        const r1 = { x: lerp(tr.x, br.x, bandY), y: lerp(tr.y, br.y, bandY) };
        ctx.strokeStyle = 'rgba(165,44,38,0.92)';
        ctx.lineWidth = Math.max(2, 0.14 * scale);
        ctx.beginPath();
        ctx.moveTo(l1.x, l1.y);
        ctx.lineTo(r1.x, r1.y);
        ctx.stroke();
      }
    }
    // masthead pennant
    if (m === 0 || m === 1) {
      const pTop = cam.projectPoint(basis(u, 0, hgt + 0.4));
      if (pTop.visible) {
        const flagLen = Math.min(46, 0.65 * pTop.s) * (isPlayer ? 1.15 : 1);
        ctx.fillStyle = pal.flag;
        ctx.beginPath();
        ctx.moveTo(pTop.x, pTop.y);
        ctx.lineTo(pTop.x + flagLen, pTop.y + 2 + Math.sin(state.time * 5 + m) * 1.6);
        ctx.lineTo(pTop.x + flagLen * 0.72, pTop.y + 4.5);
        ctx.lineTo(pTop.x, pTop.y + 3.4);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // rigging, deck furniture, crew and the red ensign
  if (isPlayer) {
    const rigging = [
      [basis(0.4, 0, 7.0), basis(0.52, 0, 2.3)],
      [basis(0.4, 0, 7.0), basis(-0.5, 0, 2.4)],
      [basis(-0.02, 0, 7.8), basis(0.45, 0.1, 2.4)],
      [basis(-0.46, 0, 5.4), basis(-0.6, 0, 2.6)],
    ];
    ctx.strokeStyle = 'rgba(60,40,28,0.55)';
    ctx.lineWidth = 0.8;
    for (const [a, b] of rigging) {
      const pa = cam.projectPoint(a);
      const pb = cam.projectPoint(b);
      if (!pa.visible || !pb.visible) continue;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
    // deck furniture and a watch of hands
    for (const [u, v] of [[0.08, 0], [-0.25, 0.16], [0.22, -0.18]]) {
      const pt = cam.projectPoint(basis(u, v, 2.28));
      if (!pt.visible) continue;
      ctx.fillStyle = 'rgba(28,18,16,0.85)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, 0.34 * pt.s, 0.14 * pt.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [u, v, coat] of [[-0.3, 0.12, '#8c2f24'], [0.16, 0.22, '#2d3d4a'], [0.44, -0.12, '#b08a4a']]) {
      const pt = cam.projectPoint(basis(u, v, 2.4));
      const head = cam.projectPoint(basis(u, v, 3.0));
      if (!pt.visible || !head.visible) continue;
      ctx.strokeStyle = coat;
      ctx.lineWidth = Math.max(1.5, 0.16 * pt.s);
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(head.x, head.y + 0.02 * pt.s);
      ctx.stroke();
      ctx.fillStyle = '#d9a179';
      ctx.beginPath();
      ctx.arc(head.x, head.y, Math.max(1, 0.11 * pt.s), 0, Math.PI * 2);
      ctx.fill();
    }
    // the red ensign at the stern staff
    const staffFoot = cam.projectPoint(basis(-0.6, 0.42, 2.4));
    const staffTop = cam.projectPoint(basis(-0.6, 0.42, 5.6));
    if (staffFoot.visible && staffTop.visible) {
      ctx.strokeStyle = '#2a1d16';
      ctx.lineWidth = Math.max(1, 0.09 * staffFoot.s);
      ctx.beginPath();
      ctx.moveTo(staffFoot.x, staffFoot.y);
      ctx.lineTo(staffTop.x, staffTop.y);
      ctx.stroke();
      const len = Math.min(64, 1.5 * staffTop.s);
      const wave = Math.sin(state.time * 3.2) * 2.2;
      ctx.fillStyle = '#a52c26';
      ctx.beginPath();
      ctx.moveTo(staffTop.x, staffTop.y);
      ctx.quadraticCurveTo(staffTop.x + len * 0.55, staffTop.y - 6 + wave, staffTop.x + len, staffTop.y - 1 + wave);
      ctx.lineTo(staffTop.x + len * 0.94, staffTop.y + len * 0.34 + wave);
      ctx.quadraticCurveTo(staffTop.x + len * 0.5, staffTop.y + len * 0.26 + wave, staffTop.x, staffTop.y + len * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(232,180,90,0.9)';
      ctx.fillRect(staffTop.x + len * 0.12, staffTop.y + len * 0.1 + wave, len * 0.72, Math.max(1.2, len * 0.05));
    }
  }

  // bowsprit and jibs
  const bow = cam.projectPoint(basis(0.55, 0, 2.4));
  const sprit = cam.projectPoint(basis(0.92, 0, 3.6));
  if (bow.visible && sprit.visible) {
    ctx.strokeStyle = '#2a1d16';
    ctx.lineWidth = Math.max(1, 0.12 * bow.s);
    ctx.beginPath();
    ctx.moveTo(bow.x, bow.y);
    ctx.lineTo(sprit.x, sprit.y);
    ctx.stroke();
    const jibTop = cam.projectPoint(basis(0.42, 0, 6.6));
    if (jibTop.visible) {
      ctx.beginPath();
      ctx.moveTo(sprit.x, sprit.y);
      ctx.lineTo(jibTop.x, jibTop.y);
      ctx.quadraticCurveTo((sprit.x + jibTop.x) / 2 + 4, (sprit.y + jibTop.y) / 2, bow.x, bow.y - 4);
      ctx.closePath();
      ctx.fillStyle = pal.sail;
      ctx.fill();
      ctx.strokeStyle = pal.sailDark;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }

  // captain's lantern at the stern
  const lantern = cam.projectPoint(basis(-0.5, 0, 3.2));
  if (lantern.visible) {
    const lr = Math.max(3, 1.6 * lantern.s);
    const glow = ctx.createRadialGradient(lantern.x, lantern.y, 0.5, lantern.x, lantern.y, lr);
    glow.addColorStop(0, 'rgba(255,222,150,0.95)');
    glow.addColorStop(0.3, 'rgba(255,170,80,0.35)');
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lantern.x, lantern.y, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  // marked-prize and enemy labels
  if (!isPlayer) {
    const label = cam.project(ship.x, 8.6, ship.z);
    if (label.visible && label.z < 220) {
      ctx.textAlign = 'center';
      ctx.font = '700 10px Georgia, serif';
      ctx.fillStyle = ship.marked ? '#ffd57f' : 'rgba(232,220,200,0.82)';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 6;
      ctx.fillText(ship.name, label.x, label.y);
      if (ship.marked) {
        ctx.font = '700 8px Georgia, serif';
        ctx.fillStyle = '#ffb46a';
        ctx.fillText('✦ MARKED PRIZE', label.x, label.y + 11);
      }
      if (ship.hull < ship.hullMax) {
        const bw = 44;
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(label.x - bw / 2, label.y + 16, bw, 3);
        ctx.fillStyle = ship.marked ? '#ffc46a' : '#d9705a';
        ctx.fillRect(label.x - bw / 2, label.y + 16, bw * clamp(ship.hull / ship.hullMax, 0, 1), 3);
      }
      ctx.shadowBlur = 0;
    }
    }
  ctx.restore();
}

function drawWake(ctx, cam, state, ship, fwd, right, L) {
  const speed = clamp(ship.speed / 9, 0.1, 1);
  ctx.save();
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const t = i / 10;
      const back = -0.55 - t * 2.4;
      const spread = 0.5 + t * (2.4 + speed * 1.6);
      const pt = cam.project(ship.x + fwd.x * back * L * 0.5 + right.x * spread, 0.05, ship.z + fwd.z * back * L * 0.5 + right.z * spread);
      if (!pt.visible) continue;
      ctx.globalAlpha = (1 - t) * 0.9 * speed;
      ctx.fillStyle = '#e8f4ef';
      ctx.strokeStyle = '#e8f4ef';
      ctx.lineWidth = Math.max(1.6, (1 - t) * 4.8);
      ctx.beginPath();
      ctx.moveTo(pt.x - (side === -1 ? 16 : 0) * (1 - t), pt.y);
      ctx.lineTo(pt.x + (side === 1 ? 16 : 0) * (1 - t), pt.y + 1);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, (1 - t) * 4 + 1.2, (1 - t) * 1.8 + 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // bow spray burst while the hull is driving through the swell
  if (ship.speed > 1.5) {
    const bow = cam.project(ship.x + fwd.x * L * 0.55, 0.35, ship.z + fwd.z * L * 0.55);
    if (bow.visible) {
      const reach = clamp(bow.s * 8, 0.6, 2.4);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = (6 + hashNoise(i, 41) * 12) * reach;
        ctx.globalAlpha = (0.35 + hashNoise(i, 42) * 0.5) * speed;
        ctx.fillStyle = '#f2faf4';
        ctx.beginPath();
        ctx.ellipse(bow.x + Math.cos(a) * r, bow.y + Math.sin(a) * r * 0.45 - 2,
          1.6 + hashNoise(i, 43) * 2.2, 0.9 + hashNoise(i, 44), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.55 * speed;
      ctx.strokeStyle = '#f2faf4';
      ctx.lineWidth = 2.2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(bow.x, bow.y);
        ctx.quadraticCurveTo(bow.x + side * 8 * reach, bow.y - 6 * reach,
          bow.x + side * 18 * reach, bow.y - 2 * reach);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawPickup(ctx, cam, state, item) {
  const drift = Math.sin(state.time * 0.4 + item.drift) * 0.8;
  const pt = cam.project(item.x + drift, 0.9 + Math.sin(state.time * 1.8 + item.drift) * 0.35, item.z);
  if (!pt.visible) return;
  const s = clamp(pt.s * 60, 4, 26);
  const glow = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, s * 2.6);
  glow.addColorStop(0, 'rgba(255,212,130,0.75)');
  glow.addColorStop(1, 'rgba(255,160,70,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(pt.x - s * 2.6, pt.y - s * 2.6, s * 5.2, s * 5.2);
  ctx.save();
  ctx.translate(pt.x, pt.y);
  ctx.rotate(Math.sin(state.time + item.drift) * 0.12);
  ctx.fillStyle = '#4d3524';
  ctx.fillRect(-s * 0.6, -s * 0.5, s * 1.2, s);
  ctx.strokeStyle = '#e0b166';
  ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.strokeRect(-s * 0.6, -s * 0.5, s * 1.2, s);
  ctx.beginPath();
  ctx.moveTo(-s * 0.6, -s * 0.12);
  ctx.lineTo(s * 0.6, -s * 0.12);
  ctx.moveTo(0, -s * 0.5);
  ctx.lineTo(0, s * 0.5);
  ctx.stroke();
  ctx.restore();
  if (pt.z < 130) {
    ctx.fillStyle = 'rgba(255,225,165,0.85)';
    ctx.font = '700 9px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('FLOTSAM', pt.x, pt.y - s * 1.1);
  }
}

// ---- the Cinderwyrm ----------------------------------------------------------------------

function drawBossGlow(ctx, cam, state) {
  if (!state.boss) return;
  const pt = cam.project(state.boss.x, 0, state.boss.z);
  if (!pt.visible) return;
  const r = Math.max(80, 260 * pt.s);
  const glow = ctx.createRadialGradient(pt.x, pt.y, 4, pt.x, pt.y, r);
  glow.addColorStop(0, 'rgba(255,110,50,0.3)');
  glow.addColorStop(0.4, 'rgba(220,70,40,0.1)');
  glow.addColorStop(1, 'rgba(180,50,30,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(pt.x - r, pt.y - r * 0.7, r * 2, r * 1.4);
}

function drawBoss(ctx, cam, state, boss) {
  const trail = boss.trail ?? [];
  const seg = trail.length > 2 ? trail : [{ x: boss.x, z: boss.z }];
  const n = Math.min(9, seg.length);
  // body from tail to head so the head sits on top
  for (let i = n - 1; i >= 1; i--) {
    const p0 = seg[Math.min(seg.length - 1, i * 3)];
    const p1 = seg[Math.min(seg.length - 1, (i - 1) * 3)];
    const wave = Math.sin(state.time * 2.2 - i * 0.8) * 0.9;
    const mid = cam.project((p0.x + p1.x) / 2 + wave, 2.2 + Math.sin(i * 0.9 + state.time * 1.8) * 2.2, (p0.z + p1.z) / 2);
    if (!mid.visible) continue;
    const scale = clamp(mid.s * 11, 2, 38);
    const body = ctx.createLinearGradient(mid.x, mid.y - scale, mid.x, mid.y + scale);
    body.addColorStop(0, '#3a1a17');
    body.addColorStop(0.55, '#24110f');
    body.addColorStop(1, '#12090a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(mid.x, mid.y, scale * (2.3 - i * 0.12), scale * 1.25, Math.atan2(p1.x - p0.x, p1.z - p0.z), 0, Math.PI * 2);
    ctx.fill();
    // dorsal ember spines
    for (let k = -1; k <= 1; k++) {
      const spike = cam.project((p0.x + p1.x) / 2 + k * 2, 5 + Math.sin(i * 0.6) * 2, (p0.z + p1.z) / 2);
      if (!spike.visible) continue;
      ctx.fillStyle = k === 0 ? '#ff8a3c' : '#8c2f1c';
      ctx.globalAlpha = k === 0 ? 0.9 : 0.6;
      ctx.beginPath();
      ctx.moveTo(spike.x - 2, spike.y + 3);
      ctx.lineTo(spike.x, spike.y - scale * 1.1);
      ctx.lineTo(spike.x + 3, spike.y + 3);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // glowing cracks
    ctx.strokeStyle = 'rgba(255,126,58,0.55)';
    ctx.lineWidth = Math.max(0.8, scale * 0.07);
    ctx.beginPath();
    ctx.moveTo(mid.x - scale * 1.2, mid.y + scale * 0.1);
    ctx.lineTo(mid.x - scale * 0.2, mid.y - scale * 0.2);
    ctx.lineTo(mid.x + scale * 0.9, mid.y + scale * 0.3);
    ctx.stroke();
  }
  // head
  const headPt = cam.project(boss.x, 4.6 + Math.sin(state.time * 1.6) * 1.2, boss.z);
  if (!headPt.visible) return;
  const s = clamp(headPt.s * 11, 3, 28);
  ctx.save();
  ctx.translate(headPt.x, headPt.y);
  ctx.rotate(Math.sin(state.time * 0.8) * 0.06);
  // neck rising out of the water
  ctx.fillStyle = '#2a1311';
  ctx.beginPath();
  ctx.ellipse(-s * 0.55, s * 0.8, s * 0.7, s * 0.55, -0.2, 0, Math.PI * 2);
  ctx.fill();
  // serpent skull: long tapered snout, narrow crest
  const skull = ctx.createLinearGradient(0, -s, 0, s * 0.6);
  skull.addColorStop(0, boss.hurt > 0 ? '#ffb46c' : '#5c2620');
  skull.addColorStop(0.55, '#2c1311');
  skull.addColorStop(1, '#150a0b');
  ctx.fillStyle = skull;
  ctx.beginPath();
  ctx.moveTo(s * 1.28, s * 0.06);
  ctx.quadraticCurveTo(s * 0.95, -s * 0.34, s * 0.28, -s * 0.48);
  ctx.quadraticCurveTo(-s * 0.55, -s * 0.62, -s * 0.92, -s * 0.08);
  ctx.quadraticCurveTo(-s * 0.82, s * 0.45, -s * 0.2, s * 0.5);
  ctx.lineTo(s * 0.7, s * 0.46);
  ctx.quadraticCurveTo(s * 1.12, s * 0.4, s * 1.28, s * 0.06);
  ctx.closePath();
  ctx.fill();
  // open lower jaw
  ctx.fillStyle = '#1a0a0a';
  ctx.beginPath();
  ctx.ellipse(s * 0.82, s * 0.38, s * 0.5, s * 0.15, 0.12, 0, Math.PI * 2);
  ctx.fill();
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = '#efe0c0';
    ctx.beginPath();
    ctx.moveTo(s * (0.5 + k * 0.18), s * 0.28);
    ctx.lineTo(s * (0.55 + k * 0.18), s * 0.42);
    ctx.lineTo(s * (0.6 + k * 0.18), s * 0.28);
    ctx.closePath();
    ctx.fill();
  }
  // crest spines along the skull, not legs
  ctx.fillStyle = '#6e2418';
  for (let k = 0; k < 4; k++) {
    const bx = -s * (0.1 + k * 0.22);
    ctx.beginPath();
    ctx.moveTo(bx + s * 0.08, -s * 0.5);
    ctx.lineTo(bx, -s * (0.78 + k * 0.05));
    ctx.lineTo(bx - s * 0.1, -s * 0.46);
    ctx.closePath();
    ctx.fill();
  }
  // ember eyes sunk under a brow
  for (const ex of [-s * 0.32, s * 0.3]) {
    const glow = ctx.createRadialGradient(ex, -s * 0.12, 0.5, ex, -s * 0.12, s * 0.24);
    glow.addColorStop(0, '#fff3c4');
    glow.addColorStop(0.35, '#ff9438');
    glow.addColorStop(1, 'rgba(255,90,30,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, -s * 0.12, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a0b03';
    ctx.beginPath();
    ctx.ellipse(ex, -s * 0.11, s * 0.035, s * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // swept-back horns
  ctx.strokeStyle = '#c9a276';
  ctx.lineWidth = Math.max(1, s * 0.055);
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, -s * 0.36);
  ctx.quadraticCurveTo(-s * 0.95, -s * 0.86, -s * 1.3, -s * 0.5);
  ctx.moveTo(-s * 0.72, -s * 0.24);
  ctx.quadraticCurveTo(-s * 1.15, -s * 0.6, -s * 1.28, -s * 0.16);
  ctx.stroke();
  ctx.restore();

  const label = cam.project(boss.x, 16, boss.z);
  if (label.visible && label.z < 340) {
    ctx.textAlign = 'center';
    ctx.font = '800 12px Georgia, serif';
    ctx.fillStyle = '#ffb173';
    ctx.shadowColor = '#5c1400';
    ctx.shadowBlur = 9;
    ctx.fillText('THE CINDERWYRM', label.x, label.y);
    ctx.shadowBlur = 0;
  }
}

// ---- effects -----------------------------------------------------------------------------

function drawEffects(ctx, cam, state) {
  for (const e of state.effects) {
    const t = e.t / e.dur;
    if (e.kind === 'tracer') {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const k = i / 24;
        const x = lerp(e.from.x, e.to.x, k);
        const z = lerp(e.from.z, e.to.z, k);
        const y = 1.6 + Math.sin(Math.PI * k) * (6 + Math.hypot(e.to.x - e.from.x, e.to.z - e.from.z) * 0.06);
        const pt = cam.project(x, y, z);
        if (pt.visible) pts.push(pt);
      }
      if (pts.length < 2) continue;
      const head = Math.min(pts.length - 1, Math.floor(t * pts.length));
      ctx.save();
      ctx.strokeStyle = 'rgba(255,220,160,0.2)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i <= head; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.strokeStyle = e.color;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (pts[head]) {
        // motion streak: a comet tail behind the falling shot, weighted toward the ball
        const tailIdx = Math.max(0, head - 5);
        const tg = ctx.createLinearGradient(pts[tailIdx].x, pts[tailIdx].y, pts[head].x, pts[head].y);
        tg.addColorStop(0, 'rgba(255,220,160,0)');
        tg.addColorStop(1, 'rgba(255,240,190,0.95)');
        ctx.strokeStyle = tg;
        ctx.lineWidth = 4.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[tailIdx].x, pts[tailIdx].y);
        for (let i = tailIdx + 1; i <= head; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
        const hg = ctx.createRadialGradient(pts[head].x, pts[head].y, 0, pts[head].x, pts[head].y, 9);
        hg.addColorStop(0, 'rgba(255,246,210,0.95)');
        hg.addColorStop(1, 'rgba(255,190,110,0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(pts[head].x, pts[head].y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff0c0';
        ctx.beginPath();
        ctx.arc(pts[head].x, pts[head].y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (e.kind === 'smoke') {
      const pt = cam.project(e.x, e.y + t * 4, e.z);
      if (!pt.visible) continue;
      const r = Math.max(2, e.size * 2.0 * pt.s) * (0.4 + t);
      ctx.globalAlpha = (1 - t) * 0.42;
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (e.kind === 'splash') {
      const pt = cam.project(e.x, 0.1, e.z);
      if (!pt.visible) continue;
      const fade = 1 - t;
      const r = Math.min(34, Math.max(5, 3.2 * pt.s)) * (0.6 + t * 1.9) * (0.7 + e.size * 0.3);
      // expanding ring of foam where the ball struck
      ctx.strokeStyle = `rgba(226,244,240,${fade * 0.85})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, r, r * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      // the plume itself: a tall, tapered column of spray with a bright core
      const plumeH = r * (1.9 + 1.4 * Math.sin(Math.PI * Math.min(1, t * 1.5))) * fade;
      const pg = ctx.createLinearGradient(pt.x, pt.y, pt.x, pt.y - plumeH);
      pg.addColorStop(0, `rgba(240,252,246,${fade * 0.95})`);
      pg.addColorStop(0.6, `rgba(207,233,228,${fade * 0.7})`);
      pg.addColorStop(1, 'rgba(207,233,228,0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(pt.x - r * 0.32, pt.y);
      ctx.quadraticCurveTo(pt.x - r * 0.2, pt.y - plumeH * 0.7, pt.x, pt.y - plumeH);
      ctx.quadraticCurveTo(pt.x + r * 0.2, pt.y - plumeH * 0.7, pt.x + r * 0.32, pt.y);
      ctx.closePath();
      ctx.fill();
      for (let k = -3; k <= 3; k++) {
        const hgt = (10 + Math.sin(k * 2.1 + 1) * 5) * fade;
        ctx.strokeStyle = `rgba(242,252,248,${fade * 0.9})`;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(pt.x + k * r * 0.2, pt.y);
        ctx.lineTo(pt.x + k * r * 0.42, pt.y - hgt);
        ctx.stroke();
        ctx.fillStyle = `rgba(248,255,250,${fade * 0.9})`;
        ctx.beginPath();
        ctx.arc(pt.x + k * r * 0.42, pt.y - hgt, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.kind === 'burst') {
      const pt = cam.project(e.x, 2, e.z);
      if (!pt.visible) continue;
      const r = Math.min(130, Math.max(4, 4.2 * pt.s)) * (0.4 + t * 2) * e.size;
      const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, r);
      g.addColorStop(0, `rgba(255,240,180,${(1 - t) * 0.95})`);
      g.addColorStop(0.35, `rgba(255,150,60,${(1 - t) * 0.75})`);
      g.addColorStop(1, 'rgba(180,50,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'flash') {
      const pt = cam.project(e.x, 2.2, e.z);
      if (!pt.visible) continue;
      const r = Math.max(3, 14 * pt.s) * (1 - t);
      const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
      g.addColorStop(0, 'rgba(255,245,200,0.95)');
      g.addColorStop(0.5, 'rgba(255,170,60,0.6)');
      g.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'wake') {
      const pt = cam.project(e.x, 0.05, e.z);
      if (!pt.visible) continue;
      const r = Math.min(44, Math.max(1, 2.2 * pt.s)) * (0.4 + t * 2);
      ctx.strokeStyle = `rgba(200,228,224,${(1 - t) * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, r, r * 0.25, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.kind === 'breath') {
      const from = cam.project(e.x, 6, e.z);
      const to = cam.project(e.to.x, 1.4, e.to.z);
      if (!from.visible || !to.visible) continue;
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      const g = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
      g.addColorStop(0, 'rgba(255,240,170,0.95)');
      g.addColorStop(0.4, 'rgba(255,140,50,0.8)');
      g.addColorStop(1, 'rgba(190,40,20,0.1)');
      ctx.strokeStyle = g;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(4, 18 * to.s * (1 - t * 0.5));
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo((from.x + to.x) / 2, Math.min(from.y, to.y) - 30, to.x, to.y);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawFloats(ctx, cam, state) {
  for (const f of state.floats) {
    const pt = cam.project(f.x, 8 + f.t * 6, f.z);
    if (!pt.visible) continue;
    ctx.save();
    ctx.globalAlpha = clamp(1 - f.t / 2.6, 0, 1);
    ctx.font = '700 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = f.color;
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 5;
    ctx.fillText(f.text, pt.x, pt.y);
    ctx.restore();
  }
}

function drawVignette(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h * 0.55, h * 0.2, w / 2, h * 0.55, h * 0.95);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.72, 'rgba(0,0,0,0.1)');
  g.addColorStop(1, 'rgba(4,6,12,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
