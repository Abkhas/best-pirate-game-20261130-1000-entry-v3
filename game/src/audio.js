// Procedural sound, no audio files and no network: the wind is filtered noise, the guns are
// a noise crack over a low sine thump, and the ship's bell is a struck partial.

export function createAudio() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let windFilter = null;
  let started = false;

  function noiseBuffer(seconds = 2) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.96 + white * 0.04;
      data[i] = last * 6;
    }
    return buffer;
  }

  function start() {
    if (started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);

    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(3);
    source.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 500;
    windGain = ctx.createGain();
    windGain.gain.value = 0.08;
    source.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    source.start();
    started = true;
  }

  function boom(distant = false) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const length = 0.5;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(length);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(distant ? 380 : 1200, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + length);
    const g = ctx.createGain();
    g.gain.setValueAtTime(distant ? 0.12 : 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + length);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(distant ? 70 : 110, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    const og = ctx.createGain();
    og.gain.setValueAtTime(distant ? 0.08 : 0.35, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(og);
    og.connect(master);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  function chime(freq, gain = 0.12, dur = 0.5) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur);
  }

  function boss() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 2.2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
    osc.connect(filter);
    filter.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 2.5);
  }

  return {
    start,
    updateWind(strength, speed) {
      if (!ctx) return;
      const target = 0.035 + strength / 260 + speed / 400;
      windGain.gain.value += (target - windGain.gain.value) * 0.05;
      windFilter.frequency.value = 320 + strength * 30 + speed * 18;
    },
    play(events) {
      if (!ctx) return;
      for (const e of events) {
        if (e.type === 'cannon') boom(Boolean(e.distant));
        else if (e.type === 'hit') chime(e.incoming ? 90 : 210, 0.16, 0.24);
        else if (e.type === 'coin') { chime(880, 0.09, 0.3); setTimeout(() => chime(1320, 0.07, 0.35), 60); }
        else if (e.type === 'bell') { chime(660, 0.12, 1.1); chime(990, 0.05, 0.8); }
        else if (e.type === 'hammer') { chime(150, 0.18, 0.18); chime(95, 0.14, 0.24); }
        else if (e.type === 'boss') boss();
        else if (e.type === 'boss-fire') boom(false);
        else if (e.type === 'win') { chime(523, 0.1, 0.5); setTimeout(() => chime(784, 0.09, 0.6), 140); }
        else if (e.type === 'chart') chime(1046, 0.05, 0.25);
        else if (e.type === 'boss-down') boss();
      }
    },
  };
}
