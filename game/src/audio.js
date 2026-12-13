// audio.js — gentle WebAudio bleeps, all synthesised in code (no audio files).

let ctx = null;
let muted = false;

/** Create the audio context on the first user gesture (browser rule). */
export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) ctx = new AC();
}

export function setMuted(value) {
  muted = value;
}
export function isMuted() {
  return muted;
}

/** One soft sine/triangle note with a quick decay. */
function note(freq, delay = 0, length = 0.16, type = 'sine', volume = 0.12) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.05);
}

export const playStep = () => note(210 + Math.random() * 40, 0, 0.07, 'triangle', 0.025);
export const playBump = () => note(120, 0, 0.12, 'triangle', 0.06);
export const playFirefly = () => {
  note(880, 0, 0.14, 'sine', 0.1);
  note(1318, 0.07, 0.2, 'sine', 0.09);
};
export const playKey = () => {
  note(659, 0, 0.16, 'triangle', 0.12);
  note(988, 0.1, 0.22, 'triangle', 0.12);
  note(1318, 0.2, 0.3, 'sine', 0.1);
};
export const playGuardian = () => {
  note(392, 0, 0.25, 'sawtooth', 0.05);
  note(311, 0.16, 0.35, 'sawtooth', 0.05);
};
export const playWin = () => {
  [523, 659, 784, 1046, 784, 1046].forEach((f, i) => note(f, i * 0.13, 0.34, 'triangle', 0.12));
};
export const playClick = () => note(740, 0, 0.08, 'sine', 0.07);
