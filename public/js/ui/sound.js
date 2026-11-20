// Small synthesized sound effects (no files to download). Browsers only allow
// audio after the first tap, so the context starts on the first pointerdown.
// No background music: playtesting found it annoying. Add it only if asked.
let AC = null, OUT = null;
export const sound = { on: (() => { try { return localStorage.getItem('bg-sfx') !== 'off'; } catch { return true; } })() };

function ready() {
  if (AC) return true;
  const C = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!C) return false;
  AC = new C(); OUT = AC.createGain(); OUT.gain.value = 0.5; OUT.connect(AC.destination);
  return true;
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', () => { if (ready() && AC.state === 'suspended') AC.resume(); }, { passive: true });

function tone(f, t, dur, type, vol, f2) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(OUT); o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, dur, vol, freq) {
  const len = Math.floor(AC.sampleRate * dur), buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const n = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  n.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq || 900; g.gain.value = vol;
  n.connect(f); f.connect(g); g.connect(OUT); n.start(t);
}

const KINDS = {
  build: (t, v) => { noise(t, 0.12, 0.5 * v, 500); tone(150, t, 0.22, 'sine', 0.6 * v, 80); tone(980, t + 0.03, 0.12, 'triangle', 0.12 * v); },
  link: (t, v) => { noise(t, 0.09, 0.35 * v, 1400); noise(t + 0.13, 0.09, 0.3 * v, 1200); tone(330, t, 0.25, 'triangle', 0.18 * v, 440); },
  sell: (t, v) => { tone(1318, t, 0.12, 'square', 0.08 * v); tone(1760, t + 0.09, 0.35, 'triangle', 0.18 * v); },
  coin: (t, v) => { tone(1568, t, 0.18, 'triangle', 0.14 * v); },
  turn: (t, v) => { tone(880, t, 1.3, 'sine', 0.22 * v); tone(1174.7, t + 0.2, 1.4, 'sine', 0.2 * v); },
  end: (t, v) => { [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.12, 0.6, 'triangle', 0.16 * v)); },
};

export function play(kind, vol = 1) {
  if (!sound.on || !KINDS[kind] || !AC || AC.state !== 'running') return;
  KINDS[kind](AC.currentTime + 0.01, vol);
}
export function setSound(on) {
  sound.on = on;
  try { localStorage.setItem('bg-sfx', on ? 'on' : 'off'); } catch {}
  if (on && ready()) { AC.resume(); play('build'); }
}
