// Optional, synthesized UI sounds (Web Audio, no files). Off by default.

let ctx: AudioContext | null = null;
let enabled = (() => {
  try {
    return localStorage.getItem("fof:sound") === "1";
  } catch {
    return false;
  }
})();

export const soundOn = () => enabled;

export function toggleSound() {
  enabled = !enabled;
  try {
    localStorage.setItem("fof:sound", enabled ? "1" : "0");
  } catch {}
  if (enabled) play("click");
  return enabled;
}

function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.08) {
  const a = ac();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, a.currentTime + start);
  g.gain.setValueAtTime(0, a.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, a.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + start);
  o.stop(a.currentTime + start + dur + 0.05);
}

function noise(start: number, dur: number, gain = 0.12, lowpass = 900) {
  const a = ac();
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = lowpass;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start(a.currentTime + start);
}

export type Sfx = "click" | "encrypt" | "clash" | "highground" | "win" | "lose";

export function play(s: Sfx, delayMs = 0) {
  if (!enabled) return;
  const t = delayMs / 1000;
  try {
    switch (s) {
      case "click":
        tone(880, t, 0.05, "square", 0.03);
        break;
      case "encrypt":
        for (let i = 0; i < 6; i++) tone(600 + Math.random() * 900, t + i * 0.05, 0.04, "square", 0.025);
        break;
      case "clash":
        noise(t, 0.25, 0.14, 1200);
        tone(110, t, 0.2, "sawtooth", 0.04);
        break;
      case "highground":
        tone(660, t, 0.25, "triangle", 0.06);
        tone(990, t + 0.12, 0.35, "triangle", 0.05);
        break;
      case "win":
        [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.12, 0.35, "triangle", 0.07));
        break;
      case "lose":
        [392, 330, 262].forEach((f, i) => tone(f, t + i * 0.18, 0.45, "sine", 0.07));
        break;
    }
  } catch {}
}
