// Fenkeep — sound.
//
// Tiny WebAudio bleeps synthesized in code: a deposit thunk, a build
// knock, a chime when a chain completes, a low splash for the Wetmoon.
// No audio files anywhere; the context wakes on the first click, and M
// (or the SND button) silences it.

let ctx = null;
let muted = false;

function ensureContext() {
  if (ctx) return ctx;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    ctx = null;
  }
  return ctx;
}

export function setMuted(value) {
  muted = value;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type = 'square', gain = 0.05, slideTo = null) {
  const ac = ensureContext();
  if (!ac || muted) return;
  if (ac.state === 'suspended') ac.resume();
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export function bleep(kind) {
  if (muted) return;
  switch (kind) {
    case 'deposit': tone(180, 0.09, 'triangle', 0.07, 120); break;
    case 'chime': tone(660, 0.12, 'sine', 0.05); setTimeout(() => tone(880, 0.14, 'sine', 0.04), 60); break;
    case 'build': tone(140, 0.16, 'square', 0.06, 90); setTimeout(() => tone(520, 0.18, 'triangle', 0.05), 90); break;
    case 'splash': tone(320, 0.4, 'sine', 0.06, 70); break;
    case 'click': tone(440, 0.05, 'square', 0.03); break;
    case 'alarm': tone(220, 0.2, 'sawtooth', 0.045, 160); break;
    case 'win': [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.06), i * 110)); break;
    case 'lose': tone(300, 0.5, 'sine', 0.06, 110); break;
    default: break;
  }
}
