// sound.js — every noise is synthesized with WebAudio: soft footsteps on wet
// stone, a brass-key chime, gem sparkle, gate clank, wisp chill, win fanfare,
// and a low watery drone under it all. No audio files, no network.

let ctx = null;
let master = null;
let droneNodes = null;
let muted = false;

export function isMuted() { return muted; }

export function setMuted(value) {
  muted = !!value;
  if (master) master.gain.value = muted ? 0 : 0.9;
  return muted;
}

function ensureCtx() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  master.connect(ctx.destination);
  return ctx;
}

function tone(freq, { type = 'sine', dur = 0.18, gain = 0.16, slide = 0, delay = 0 } = {}) {
  const ac = ensureCtx();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst({ dur = 0.09, gain = 0.1, freq = 900, q = 0.8, delay = 0 } = {}) {
  const ac = ensureCtx();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  unlock() { ensureCtx(); },
  step() { noiseBurst({ dur: 0.055, gain: 0.035, freq: 420 + Math.random() * 160, q: 0.6 }); },
  bump() { tone(96, { type: 'triangle', dur: 0.11, gain: 0.12, slide: -34 }); noiseBurst({ dur: 0.06, gain: 0.05, freq: 260 }); },
  gem() { tone(1180, { dur: 0.16, gain: 0.1 }); tone(1760, { dur: 0.24, gain: 0.09, delay: 0.06 }); },
  key() { [660, 880, 1320].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.22, gain: 0.12, delay: i * 0.07 })); },
  gate() {
    noiseBurst({ dur: 0.28, gain: 0.14, freq: 340, q: 2.2 });
    tone(142, { type: 'square', dur: 0.3, gain: 0.05, slide: -40 });
    tone(523, { type: 'triangle', dur: 0.3, gain: 0.1, delay: 0.16 });
  },
  locked() { tone(196, { type: 'square', dur: 0.13, gain: 0.07 }); tone(185, { type: 'square', dur: 0.16, gain: 0.07, delay: 0.11 }); },
  trap() { noiseBurst({ dur: 0.16, gain: 0.16, freq: 2400, q: 3 }); tone(880, { type: 'sawtooth', dur: 0.2, gain: 0.06, slide: -520 }); },
  wisp() { tone(740, { dur: 0.5, gain: 0.13, slide: -460 }); tone(1108, { dur: 0.42, gain: 0.07, slide: -700, delay: 0.05 }); },
  click() { tone(520, { type: 'triangle', dur: 0.07, gain: 0.06 }); },
  win() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.5, gain: 0.14, delay: i * 0.11 }));
    tone(262, { type: 'sine', dur: 1.1, gain: 0.12, delay: 0.1 });
    noiseBurst({ dur: 0.7, gain: 0.04, freq: 5200, q: 0.5, delay: 0.2 });
  },
};

export function startDrone() {
  const ac = ensureCtx();
  if (!ac || droneNodes) return;
  const gain = ac.createGain();
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(0.035, ac.currentTime + 2.5);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 320;
  const oscA = ac.createOscillator(); oscA.type = 'sine'; oscA.frequency.value = 73.4;
  const oscB = ac.createOscillator(); oscB.type = 'sine'; oscB.frequency.value = 110.2;
  const lfo = ac.createOscillator(); lfo.frequency.value = 0.07;
  const lfoGain = ac.createGain(); lfoGain.gain.value = 90;
  lfo.connect(lfoGain).connect(filter.frequency);
  oscA.connect(filter); oscB.connect(filter);
  filter.connect(gain).connect(master);
  oscA.start(); oscB.start(); lfo.start();
  droneNodes = { gain, oscA, oscB, lfo };
}
