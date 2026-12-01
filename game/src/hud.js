// The captain's instruments: five framed plates on the edges of the sea, the named-mechanic
// banner, the boss warning, the ledger and the prize card. Everything printed here is read
// from sim.js / config.js on the same frame the guns use it.

import { CAPTAIN, STATIONS, AMMO, AMMO_ORDER, GOODS, GOODS_ORDER, HULL_MAX, SAIL_MAX, CONTRACT, marketPrice, dialPenaltyLabel } from './config.js';
import { crewTotal, derived, totalCargo } from './sim.js';
import { compass, clamp, angleDelta } from './util.js';
import { drawMinimap, drawFullChart, chartLabel } from './chart.js';

export function createHud(state, actions) {
  const root = document.getElementById('hud');
  root.innerHTML = hudTemplate();
  const ledger = document.getElementById('ledger');
  const cardLayer = document.getElementById('card');
  const start = document.getElementById('start');
  const refs = {};
  root.querySelectorAll('[data-ref]').forEach((el) => { refs[el.dataset.ref] = el; });

  drawPortrait(document.getElementById('portrait'));
  drawBossEye(document.getElementById('boss-portrait'));
  const mini = document.getElementById('minimap');
  const miniCtx = mini.getContext('2d');

  root.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    btn.blur();
    actions(btn.dataset.act, btn.dataset);
  });
  ledger.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    btn.blur();
    actions(btn.dataset.act, btn.dataset);
  });
  cardLayer.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn) return;
    actions(btn.dataset.act, btn.dataset);
  });
  document.getElementById('set-sail').addEventListener('click', () => actions('start'));

  const hud = {
    refs,
    start,
    ledger,
    cardLayer,
    openLedger() {
      ledger.hidden = false;
      hud.renderLedger(state);
      const c = document.getElementById('fullchart');
      const r = c.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.max(320, Math.floor(r.width * dpr));
      c.height = Math.max(240, Math.floor(r.height * dpr));
      const ctx = c.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFullChart(ctx, state, r.width, r.height);
    },
    closeLedger() {
      ledger.hidden = true;
    },
    hideStart() {
      start.classList.add('hidden');
    },
    update() {
      const d = derived(state);
      const arc = d.arc;
      refs.day.textContent = `${state.day}`;
      refs.daystat.textContent = `${state.day}`;
      refs.gold.textContent = `${Math.round(state.gold)}`;
      refs.notoriety.textContent = `${Math.round(state.notoriety)}`;
      refs.chart.textContent = `${state.chart}%`;
      refs.chartbar.style.width = `${state.chart}%`;
      refs.hull.textContent = `${Math.round(state.player.hull)}`;
      refs.hullbar.style.width = `${(state.player.hull / HULL_MAX) * 100}%`;
      refs.sails.textContent = `${Math.round(state.player.sails)}`;
      refs.sailsbar.style.width = `${(state.player.sails / SAIL_MAX) * 100}%`;
      refs.prizes.textContent = `${state.prizes}`;
      refs.gaol.textContent = `${state.player.prisoners}`;
      refs.day2.textContent = `${state.day}`;
      refs.speed.textContent = `${state.player.speed.toFixed(1)} kn`;
      refs.sailpct.textContent = `${Math.round(state.player.sail * 100)}%`;
      refs.crewtxt.textContent = `${crewTotal(state)} / 30`;
      refs.crewtxt3.textContent = `${crewTotal(state)} HANDS`;
      refs.crewbar.style.width = `${(crewTotal(state) / 30) * 100}%`;
      refs.contracttitle.textContent = state.contract.state === 'done' ? 'Contract fulfilled' : CONTRACT.title;
      refs.contractmeta.innerHTML = state.contract.state === 'done'
        ? `<span>PRIZE IN THE HOLD</span><b>+${CONTRACT.reward}G PAID</b>`
        : `<span>REWARD <b>${CONTRACT.reward}G</b></span><span>TARGET <b>HMS VIGILANT</b></span>`;
      refs.contract.classList.toggle('done', state.contract.state === 'done');

      refs.bannerNum.textContent = `${arc.arcDeg.toFixed(1)}°`;
      refs.bannerSub.textContent = `WIND ${arc.windDeg >= 0 ? '+' : ''}${arc.windDeg.toFixed(1)}° · SPREAD ${arc.spread.toFixed(1)}° · RANGE ${Math.round(arc.range)} YD`;
      refs.bannerArc.textContent = `ARC OF THE ${state.aim.side === 'port' ? 'PORT' : 'STARBOARD'} BROADSIDE`;
      refs.winddir.textContent = `${compass(state.wind.to + Math.PI)} · ${state.wind.strength.toFixed(1)} KN`;
      refs.windlabel.textContent = `WIND OFF THE ${windSide(state)}`;
      refs.windarrow.style.transform = `rotate(${(state.wind.to * 180) / Math.PI}deg)`;

      refs.dialSpeed.textContent = `×${d.speedMul.toFixed(2)}`;
      refs.dialGuns.textContent = `${d.reloadSec.toFixed(1)}s`;
      refs.dialHold.textContent = `${d.cargoCap}t`;
      refs.dialFoot.innerHTML = `HULL SPD <b>${d.hullSpeed.toFixed(1)} kn</b> · RELOAD <b>${d.reloadSec.toFixed(1)}s</b> · HOLD <b>${d.cargoCap}t</b>`;
      refs.dialPenalty.textContent = dialPenaltyLabel(state.player.dial);
      updatePips(refs, state);
      refs.dialPenalty.textContent = dialPenaltyLabel(state.player.dial);
      updatePips(refs, state);

      refs.readyp.textContent = `${Math.round(state.player.guns.port.ready * 100)}%`;
      refs.readybarP.style.width = `${state.player.guns.port.ready * 100}%`;
      refs.readys.textContent = `${Math.round(state.player.guns.starboard.ready * 100)}%`;
      refs.readybarS.style.width = `${state.player.guns.starboard.ready * 100}%`;
      refs.readyp.classList.toggle('gold', state.player.guns.port.ready >= 1);
      refs.readys.classList.toggle('gold', state.player.guns.starboard.ready >= 1);

      for (const key of AMMO_ORDER) {
        const el = refs[`ammo_${key}`];
        el.classList.toggle('on', state.ammo === key);
      }
      for (const st of STATIONS) {
        refs[`crew_${st.key}`].textContent = state.player.crew[st.key];
        refs[`effect_${st.key}`].textContent = stationLine(st.key, state);
        refs[`minus_${st.key}`].disabled = state.player.crew[st.key] <= 1;
        refs[`plus_${st.key}`].disabled = allOthersAtOne(state, st.key);
      }

      refs.quote.textContent = state.boss ? CAPTAIN.bossQuote : CAPTAIN.quotes[state.quoteIndex % CAPTAIN.quotes.length];
      refs.quoteship.textContent = state.boss ? 'THE CINDERWYRM IS RISING' : `ABOARD ${CAPTAIN.ship.toUpperCase()}`;
      refs.prizesline.textContent = `PRIZES ${state.prizes}`;
      refs.gaolline.textContent = `GAOL ${state.player.prisoners}`;

      const bossBanner = state.banner?.kind === 'boss';
      refs.bossbanner.hidden = !bossBanner;
      if (bossBanner) {
        refs.bossquote.textContent = `${CAPTAIN.bossQuote} — ${CAPTAIN.name}`;
        refs.bosssub.textContent = state.banner.sub;
      }
      refs.bossmeter.hidden = !state.boss;
      if (state.boss) {
        refs.bossbar.style.width = `${clamp(state.boss.hp / state.boss.maxHp, 0, 1) * 100}%`;
        refs.bosslabel.textContent = `THE CINDERWYRM · ${Math.round(state.boss.hp)} / ${state.boss.maxHp} HULL`;
      }
      refs.prompt.hidden = !(state.mode === 'sail' && state.nearestPort);
      if (state.nearestPort) refs.prompt.textContent = `F — DOCK AT ${state.nearestPort.name}`;
      const bowRel = Math.abs(angleDelta(state.player.heading, state.wind.to + Math.PI));
      const tacking = state.mode === 'sail' && !state.boss && bowRel < 0.8 && state.player.speed < 5 && state.player.sail > 0.4;
      refs.chip.hidden = !tacking;
      if (tacking) refs.chip.textContent = `TACKING · WIND ${Math.round((bowRel * 180) / Math.PI)}° OFF THE BOW · ${state.player.speed.toFixed(1)} KN`;

      drawMinimap(miniCtx, state, mini.clientWidth || 190, mini.clientHeight || 190);

      if (state.card) {
        if (cardLayer.dataset.kind !== state.card.kind) hud.showCard(state);
        cardLayer.hidden = false;
      } else {
        cardLayer.hidden = true;
        cardLayer.dataset.kind = '';
      }
    },
    showCard(s) {
      const c = s.card;
      cardLayer.hidden = false;
      cardLayer.dataset.kind = c.kind;
      cardLayer.innerHTML = `
        <div class="prize-card">
          <div class="prize-kicker">${esc(c.kicker)}</div>
          <h2 class="prize-title">${esc(c.title)}</h2>
          <div class="prize-ship">${esc(c.ship)}</div>
          <div class="prize-sub">${esc(c.subtitle)}</div>
          <div class="prize-rule"></div>
          <div class="prize-rows">
            ${c.rows.map(([k, v]) => `<div class="prize-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
          </div>
          <p class="prize-footer">${esc(c.footer)}</p>
          <button class="prize-action" data-act="card-continue">${esc(c.action)}</button>
        </div>`;
    },
    renderLedger(s) {
      const port = s.docked;
      const cap = derived(s).cargoCap;
      const cargo = totalCargo(s);
      const repairCost = Math.ceil((HULL_MAX - s.player.hull) * 2.2);
      const trade = port
        ? GOODS_ORDER.map((key) => {
          const price = marketPrice(port, key, s.day);
          return `
            <div class="trade-row">
              <span class="goods">${GOODS[key].label}</span>
              <span class="price">${price}g</span>
              <span class="have">×${s.player.cargo[key] ?? 0}</span>
              <span class="trade-actions">
                <button data-act="buy" data-key="${key}" ${s.gold < price || cargo >= cap ? 'disabled' : ''}>BUY</button>
                <button data-act="sell" data-key="${key}" ${(s.player.cargo[key] ?? 0) < 1 ? 'disabled' : ''}>SELL</button>
              </span>
            </div>`;
        }).join('')
        : `<div class="yard-row"><span>No harbour alongside.</span><span>Press <b>F</b> within 28 yd of a quay.</span></div>`;
      ledger.innerHTML = `
        <div class="ledger-shell">
          <div class="ledger-head">
            <div class="ledger-title">
              <h2>CAPTAIN'S LEDGER</h2>
              <p>${port ? `${esc(port.name)} · PIER ${s.day}` : 'ABOARD THE BRIG EMBERCHART'} · CHART / MARKET / SHIPYARD / GAOL</p>
            </div>
            <div class="ledger-head-stats">
              <div><span class="label">DAY</span><b>${s.day}</b></div>
              <div><span class="label">GOLD</span><b class="gold">${Math.round(s.gold)}g</b></div>
              <div><span class="label">CHART</span><b>${s.chart}%</b></div>
              <div><span class="label">HOLD</span><b>${cargo}/${cap}t</b></div>
              <div><span class="label">GAOL</span><b>${s.player.prisoners}</b></div>
              <div><span class="label">PRIZES</span><b>${s.prizes}</b></div>
            </div>
            <button class="ledger-close" data-act="close-ledger">CLOSE · L</button>
          </div>
          <div class="ledger-body">
            <div class="chart-frame">
              <canvas id="fullchart"></canvas>
              <div class="chart-caption">
                <span>${chartLabel(s)} · ${s.world.islands.filter((i) => i.discovered).length} SURVEYED</span>
                <span>THE NINE SEAS · CAPT. ISLA MARROW</span>
              </div>
            </div>
            <div class="ledger-side">
              <div class="ledger-card">
                <h3>CONTRACT <span>${s.contract.state === 'done' ? 'FULFILLED' : 'OPEN'}</span></h3>
                <div class="yard-row"><span>${esc(s.contract.title)}</span><b>+${s.contract.reward}g</b></div>
                <div class="yard-row"><span>Marked prize: HMS VIGILANT · revenue cutter</span><b>${s.ships.find((x) => x.id === 'vigilant' && x.alive) ? 'AT SEA' : 'TAKEN'}</b></div>
                <div class="yard-row"><span>Notoriety brings the navy, then the wyrm.</span><b>${Math.round(s.notoriety)}</b></div>
              </div>
              <div class="ledger-card">
                <h3>SHIPYARD <span>${port?.shipyard ? esc(port.name) : 'NO YARD ALONGSIDE'}</span></h3>
                <div class="yard-row"><span>Repair hull &amp; rigging</span><b>${repairCost}g</b><button class="yard-btn" data-act="repair" ${!port?.shipyard || repairCost <= 0 ? 'disabled' : ''}>REPAIR</button></div>
                <div class="yard-row"><span>Hire a hand (${crewTotal(s)}/30)</span><b>26g</b><button class="yard-btn" data-act="hire" ${!port?.shipyard || crewTotal(s) >= 30 ? 'disabled' : ''}>HIRE</button></div>
                <div class="yard-row"><span>Gun refit · +8% hit, +6% range</span><b>180g</b><button class="yard-btn" data-act="refit" data-key="guns" ${!port?.shipyard || (s.player.upgrades.guns ?? 0) >= 2 ? 'disabled' : ''}>${s.player.upgrades.guns ? `LV ${s.player.upgrades.guns}` : 'FIT'}</button></div>
                <div class="yard-row"><span>Copper sheathing · +6% speed</span><b>160g</b><button class="yard-btn" data-act="refit" data-key="copper" ${!port?.shipyard || (s.player.upgrades.copper ?? 0) >= 2 ? 'disabled' : ''}>${s.player.upgrades.copper ? `LV ${s.player.upgrades.copper}` : 'FIT'}</button></div>
              </div>
              <div class="ledger-card">
                <h3>MARKET <span>${port ? `PRICES ON DAY ${s.day}` : 'OFFSHORE'}</span></h3>
                <div class="trade-row" style="color:var(--ink-dim);font-size:8px;letter-spacing:.12em">
                  <span>GOODS</span><span style="text-align:right">BUY</span><span style="text-align:right">HELD</span><span></span>
                </div>
                ${trade}
              </div>
              <div class="ledger-card">
                <h3>GAOL <span>${s.player.prisoners} PRISONERS</span></h3>
                <div class="gaol-row">
                  <span>Ransom them ashore · <b>+16g</b> each</span>
                  <button class="yard-btn" data-act="ransom" ${!port || s.player.prisoners < 1 ? 'disabled' : ''}>RANSOM</button>
                </div>
                <div class="gaol-row" style="margin-top:4px">
                  <span>Press them to the tops · <b>+1 crew</b></span>
                  <button class="yard-btn" data-act="press" ${!port || s.player.prisoners < 1 || crewTotal(s) >= 30 ? 'disabled' : ''}>PRESS</button>
                </div>
              </div>
            </div>
          </div>
          <div class="ledger-foot">
            <span><b class="ledger-note">THE CHART IS THE GAME:</b> sail close to an island to survey it. Undiscovered water cannot be traded through.</span>
            <span>L CLOSE · F UNDOCK</span>
          </div>
        </div>`;
    },
  };
  return hud;
}

function stationLine(key, state) {
  const n = state.player.crew[key];
  switch (key) {
    case 'sail': return `+${(0.6 * n).toFixed(1)}% spd · +${(0.5 * n).toFixed(1)}% turn`;
    case 'gun': return `−${(0.09 * n).toFixed(2)}s · +${(0.8 * n).toFixed(1)}% hit`;
    case 'carp': return `+${(0.02 * n).toFixed(2)} hull/s`;
    case 'look': return `+${(0.9 * n).toFixed(1)}% survey`;
    default: return '';
  }
}

function windSide(state) {
  let rel = (state.wind.to - state.player.heading + Math.PI * 3) % (Math.PI * 2) - Math.PI;
  const quarter = Math.abs(rel) > Math.PI * 0.25;
  return `${rel < 0 ? 'PORT' : 'STARBOARD'} ${quarter ? 'QUARTER' : 'BEAM'}`;
}


function allOthersAtOne(state, key) {
  return STATIONS.every((s) => s.key === key || state.player.crew[s.key] <= 1);
}

function updatePips(refs, state) {
  for (const key of ['speed', 'guns', 'hold']) {
    const pips = refs[`pips_${key}`].children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].className = `pip ${i < state.player.dial[key] ? `on ${key}` : ''}`;
    }
  }
}

function hudTemplate() {
  const pips = (key) => Array.from({ length: 6 }, () => `<i class="pip"></i>`).join('');
  return `
  <div class="panel" id="panel-log">
    <div class="panel-title"><span>SHIP'S LOG</span><span>THE NINE SEAS</span></div>
    <div class="live-row">
      <span class="live-tag"><i class="live-dot"></i>LIVE SIM</span>
      <span class="dim">DAY <span data-ref="day">1</span> · WIND LIVE · REAL NUMBERS</span>
    </div>
    <div class="stat-grid four">
      <div class="stat"><div class="label">DAY</div><div class="value small" data-ref="daystat">1</div></div>
      <div class="stat"><div class="label">GOLD</div><div class="value gold" data-ref="gold">245</div></div>
      <div class="stat"><div class="label">NOTORIETY</div><div class="value small" data-ref="notoriety">12</div></div>
      <div class="stat"><div class="label">SPEED</div><div class="value small" data-ref="speed">0.0 kn</div></div>
    </div>
    <div class="chart-line">
      <span class="label">CHART</span>
      <span class="bar"><i data-ref="chartbar" style="width:20%"></i></span>
      <b data-ref="chart">20%</b>
    </div>
    <div class="chart-line">
      <span class="label">HULL</span>
      <span class="bar red"><i data-ref="hullbar" style="width:100%"></i></span>
      <b data-ref="hull">100</b>
    </div>
    <div class="chart-line">
      <span class="label">CANVAS</span>
      <span class="bar teal"><i data-ref="sailsbar" style="width:100%"></i></span>
      <b data-ref="sails">100</b>
    </div>
    <div class="contract" data-ref="contract">
      <div class="contract-kicker">Letter of marque · marked prize</div>
      <div class="contract-title" data-ref="contracttitle">Take HMS Vigilant's colours</div>
      <div class="contract-meta" data-ref="contractmeta"></div>
    </div>
    <div class="contract-meta" style="margin-top:5px">
      <span data-ref="prizesline">PRIZES 0</span>
      <span data-ref="gaolline">GAOL 2</span>
      <span>SAIL <b data-ref="sailpct">72%</b></span>
    </div>
  </div>

  <div class="panel" id="panel-captain">
    <div class="captain-flex">
      <div class="portrait-wrap"><canvas id="portrait" width="184" height="230"></canvas></div>
      <div class="captain-text">
        <div class="captain-name">${CAPTAIN.name}</div>
        <div class="captain-ship" data-ref="quoteship">ABOARD THE BRIG EMBERCHART</div>
        <div class="captain-quote" data-ref="quote">The sea keeps no secrets from a patient chart.</div>
        <div class="chart-line" style="margin:8px 0 0">
          <span class="label">CREW</span>
          <span class="bar teal"><i data-ref="crewbar" style="width:80%"></i></span>
          <b data-ref="crewtxt">24 / 30</b>
        </div>
      </div>
    </div>
  </div>

  <div class="panel" id="panel-dial">
    <div class="panel-title"><span>SPEED ✦ GUNS ✦ HOLD</span><span>6 PIPS</span></div>
    <div class="dial-row">
      <span class="label">SPEED</span>
      <button class="btn" data-act="dial" data-key="speed" data-delta="-1" aria-label="less speed">−</button>
      <span class="pips" data-ref="pips_speed">${pips('speed')}</span>
      <button class="btn" data-act="dial" data-key="speed" data-delta="1" aria-label="more speed">+</button>
      <span class="dial-val" data-ref="dialSpeed">×1.11</span>
    </div>
    <div class="dial-row">
      <span class="label">GUNS</span>
      <button class="btn" data-act="dial" data-key="guns" data-delta="-1" aria-label="less guns">−</button>
      <span class="pips" data-ref="pips_guns">${pips('guns')}</span>
      <button class="btn" data-act="dial" data-key="guns" data-delta="1" aria-label="more guns">+</button>
      <span class="dial-val" data-ref="dialGuns">4.9s</span>
    </div>
    <div class="dial-row">
      <span class="label">HOLD</span>
      <button class="btn" data-act="dial" data-key="hold" data-delta="-1" aria-label="less hold">−</button>
      <span class="pips" data-ref="pips_hold">${pips('hold')}</span>
      <button class="btn" data-act="dial" data-key="hold" data-delta="1" aria-label="more hold">+</button>
      <span class="dial-val" data-ref="dialHold">16t</span>
    </div>
    <div class="dial-foot">
      <span data-ref="dialFoot">HULL <b>0.0 kn</b></span>
    </div>
    <div class="dial-foot" style="border-top:0;margin-top:2px;padding-top:0">
      <span data-ref="dialPenalty">SPEED +7.5%</span>
    </div>
  </div>

  <div class="panel" id="panel-chart">
    <div class="panel-title"><span>CHART · MINIMAP</span><span>N ↑</span></div>
    <div class="minimap-wrap"><canvas id="minimap" width="380" height="380"></canvas></div>
    <div class="mini-meta">
      <span>PRIZES <b data-ref="prizes">0</b></span>
      <span>GAOL <b data-ref="gaol">0</b></span>
      <span>DAY <b data-ref="day2">1</b></span>
    </div>
    <div class="wind-strip">
      <span class="wind-compass"><span class="wind-arrow" data-ref="windarrow"></span></span>
      <span class="wind-text">
        <span class="label" data-ref="windlabel">WIND OFF THE BEAM</span>
        <b data-ref="winddir">N · 12.4 KN</b>
      </span>
    </div>
  </div>

  <div class="panel" id="panel-guns">
    <div class="panel-title"><span>BROADSIDE</span><span>PER-SIDE READINESS</span></div>
    <div class="ammo-row">
      ${AMMO_ORDER.map((key) => `
        <button class="ammo-btn" data-act="ammo" data-key="${key}" data-ref="ammo_${key}">
          <b>${AMMO[key].label}</b><span>${AMMO[key].note}</span>
        </button>`).join('')}
    </div>
    <div class="ready-row">
      <span class="label">PORT</span>
      <span class="bar"><i data-ref="readybarP" style="width:100%"></i></span>
      <b data-ref="readyp">100%</b>
    </div>
    <div class="ready-row">
      <span class="label">STBD</span>
      <span class="bar"><i data-ref="readybarS" style="width:100%"></i></span>
      <b data-ref="readys">100%</b>
    </div>
    <div class="crew-head">
      <span class="label">CREW STATIONS</span>
      <b data-ref="crewtxt3">24 HANDS</b>
    </div>
    ${STATIONS.map((st) => `
      <div class="station">
        <span class="label">${st.label}</span>
        <button class="btn" data-act="crew" data-key="${st.key}" data-delta="-1" data-ref="minus_${st.key}" aria-label="fewer ${st.crew}">−</button>
        <b data-ref="crew_${st.key}">0</b>
        <button class="btn" data-act="crew" data-key="${st.key}" data-delta="1" data-ref="plus_${st.key}" aria-label="more ${st.crew}">+</button>
        <span class="effect" data-ref="effect_${st.key}"></span>
      </div>`).join('')}
  </div>

  <div id="banner">
    <div class="banner-title">THE WIND AIMS YOUR GUNS</div>
    <div class="banner-main">
      <span class="banner-num" data-ref="bannerNum">0.0°</span>
      <span class="banner-word" data-ref="bannerArc">ARC OF THE PORT BROADSIDE</span>
    </div>
    <div class="banner-sub" data-ref="bannerSub"></div>
  </div>

  <div id="boss-banner" data-ref="bossbanner" hidden>
    <canvas id="boss-portrait" width="92" height="92" class="boss-portrait"></canvas>
    <div>
      <h2>THE CINDERWYRM RISES!</h2>
      <p data-ref="bossquote"></p>
      <p class="banner-sub" data-ref="bosssub" style="margin-top:3px"></p>
    </div>
  </div>

  <div class="boss-meter" data-ref="bossmeter" hidden>
    <div class="label"><span data-ref="bosslabel">THE CINDERWYRM</span><span>BOSS</span></div>
    <div class="bar"><i data-ref="bossbar" style="width:100%"></i></div>
  </div>

  <div class="prompt" data-ref="prompt" hidden></div>
  <div class="status-chip" data-ref="chip" hidden></div>`;
}

// ---- portrait and boss eye ---------------------------------------------------------------

function drawPortrait(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#3a2233');
  sky.addColorStop(0.55, '#a5573e');
  sky.addColorStop(1, '#e8995c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // mast and rigging behind her
  ctx.strokeStyle = 'rgba(30,18,22,0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h);
  ctx.lineTo(w * 0.2, 0);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.2, 0);
  ctx.lineTo(w * 0.95, h * 0.5);
  ctx.stroke();

  // shoulders and coat
  const skin = '#d9a179';
  const skinShadow = '#a96f52';
  ctx.fillStyle = '#2c1512';
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h);
  ctx.bezierCurveTo(w * 0.1, h * 0.66, w * 0.34, h * 0.58, w * 0.46, h * 0.55);
  ctx.lineTo(w * 0.56, h * 0.55);
  ctx.bezierCurveTo(w * 0.7, h * 0.58, w * 0.92, h * 0.67, w * 0.96, h);
  ctx.closePath();
  ctx.fill();
  // coat red panels
  ctx.fillStyle = '#6d211c';
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h);
  ctx.bezierCurveTo(w * 0.12, h * 0.72, w * 0.3, h * 0.62, w * 0.38, h * 0.6);
  ctx.lineTo(w * 0.46, h * 0.8);
  ctx.lineTo(w * 0.4, h);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w * 0.94, h);
  ctx.bezierCurveTo(w * 0.9, h * 0.72, w * 0.7, h * 0.62, w * 0.62, h * 0.6);
  ctx.lineTo(w * 0.54, h * 0.8);
  ctx.lineTo(w * 0.6, h);
  ctx.closePath();
  ctx.fill();
  // shirt and cravat
  ctx.fillStyle = '#e8dcc3';
  ctx.beginPath();
  ctx.moveTo(w * 0.38, h * 0.62);
  ctx.lineTo(w * 0.5, h * 0.78);
  ctx.lineTo(w * 0.62, h * 0.62);
  ctx.lineTo(w * 0.6, h * 0.95);
  ctx.lineTo(w * 0.4, h * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7c2b1d';
  ctx.beginPath();
  ctx.moveTo(w * 0.44, h * 0.63);
  ctx.lineTo(w * 0.5, h * 0.76);
  ctx.lineTo(w * 0.56, h * 0.63);
  ctx.lineTo(w * 0.5, h * 0.68);
  ctx.closePath();
  ctx.fill();
  // gold buttons
  ctx.fillStyle = '#e8b45a';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(w * 0.33, h * (0.74 + i * 0.08), 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w * 0.67, h * (0.74 + i * 0.08), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // neck
  ctx.fillStyle = skinShadow;
  ctx.fillRect(w * 0.43, h * 0.5, w * 0.14, h * 0.12);
  // face
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.38, w * 0.155, h * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  // cheek shadow
  ctx.fillStyle = 'rgba(150,86,60,0.35)';
  ctx.beginPath();
  ctx.ellipse(w * 0.58, h * 0.41, w * 0.08, h * 0.12, -0.2, 0, Math.PI * 2);
  ctx.fill();
  // hair
  ctx.fillStyle = '#41221c';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.3, w * 0.17, h * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#582b21';
  ctx.beginPath();
  ctx.moveTo(w * 0.35, h * 0.3);
  ctx.bezierCurveTo(w * 0.3, h * 0.5, w * 0.4, h * 0.58, w * 0.42, h * 0.56);
  ctx.bezierCurveTo(w * 0.36, h * 0.46, w * 0.38, h * 0.36, w * 0.42, h * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w * 0.65, h * 0.3);
  ctx.bezierCurveTo(w * 0.7, h * 0.5, w * 0.6, h * 0.58, w * 0.58, h * 0.56);
  ctx.bezierCurveTo(w * 0.64, h * 0.46, w * 0.62, h * 0.36, w * 0.58, h * 0.3);
  ctx.closePath();
  ctx.fill();
  // brows, eyes
  ctx.strokeStyle = '#3a211a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.42, h * 0.36);
  ctx.lineTo(w * 0.465, h * 0.345);
  ctx.moveTo(w * 0.54, h * 0.345);
  ctx.lineTo(w * 0.585, h * 0.36);
  ctx.stroke();
  ctx.fillStyle = '#f2e6cf';
  ctx.beginPath();
  ctx.ellipse(w * 0.45, h * 0.39, w * 0.028, h * 0.018, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.56, h * 0.39, w * 0.028, h * 0.018, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2c4a46';
  ctx.beginPath();
  ctx.arc(w * 0.455, h * 0.39, 2.6, 0, Math.PI * 2);
  ctx.arc(w * 0.555, h * 0.39, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // nose and mouth
  ctx.strokeStyle = 'rgba(120,64,46,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(w * 0.505, h * 0.4);
  ctx.lineTo(w * 0.495, h * 0.445);
  ctx.lineTo(w * 0.512, h * 0.45);
  ctx.stroke();
  ctx.strokeStyle = '#7a3a30';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.465, h * 0.475);
  ctx.quadraticCurveTo(w * 0.5, h * 0.485, w * 0.535, h * 0.472);
  ctx.stroke();
  // scar
  ctx.strokeStyle = 'rgba(150,80,62,0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.61, h * 0.34);
  ctx.lineTo(w * 0.6, h * 0.42);
  ctx.stroke();
  // tricorn hat
  ctx.fillStyle = '#1b1415';
  ctx.beginPath();
  ctx.moveTo(w * 0.25, h * 0.28);
  ctx.quadraticCurveTo(w * 0.34, h * 0.13, w * 0.5, h * 0.13);
  ctx.quadraticCurveTo(w * 0.66, h * 0.13, w * 0.75, h * 0.28);
  ctx.quadraticCurveTo(w * 0.6, h * 0.24, w * 0.5, h * 0.25);
  ctx.quadraticCurveTo(w * 0.4, h * 0.24, w * 0.25, h * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e8b45a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.3, h * 0.27);
  ctx.quadraticCurveTo(w * 0.5, h * 0.22, w * 0.7, h * 0.27);
  ctx.stroke();
  // feather
  ctx.strokeStyle = '#b3342f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.7, h * 0.22);
  ctx.quadraticCurveTo(w * 0.85, h * 0.12, w * 0.87, h * 0.3);
  ctx.stroke();
  // compass earring
  ctx.strokeStyle = '#e8b45a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(w * 0.64, h * 0.47, 4.5, 0, Math.PI * 2);
  ctx.stroke();
  // warm rim light from the sunset
  const rim = ctx.createLinearGradient(0, h * 0.2, w, h * 0.5);
  rim.addColorStop(0, 'rgba(255,190,110,0)');
  rim.addColorStop(1, 'rgba(255,170,90,0.18)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,220,170,0.5)';
  ctx.font = 'italic 11px Georgia, serif';
  ctx.fillText('I.M.', w * 0.82, h - 8);
}

function drawBossEye(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const bg = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  bg.addColorStop(0, '#5c1c0f');
  bg.addColorStop(1, '#140807');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#7a2a16';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, h * (0.1 + i * 0.16));
    ctx.lineTo(w * 0.4, h * (0.4 + i * 0.03));
    ctx.stroke();
  }
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.3);
  glow.addColorStop(0, '#fff3c0');
  glow.addColorStop(0.3, '#ff9438');
  glow.addColorStop(1, 'rgba(255,70,20,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, w * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a0703';
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, 4, 16, 0, 0, Math.PI * 2);
  ctx.fill();
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
