// Tiny WebAudio synth: every sound is generated, nothing to download.
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let pourSrc: AudioBufferSourceNode | null = null;
let pourGain: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

export function initAudio() {
  if (ac) {
    if (ac.state === "suspended") ac.resume();
    return;
  }
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch {
    ac = null;
  }
}

export function setMuted(m: boolean) {
  muted = m;
  if (master && ac) master.gain.setTargetAtTime(m ? 0 : 0.7, ac.currentTime, 0.02);
}
export const isMuted = () => muted;

function tone(freq: number, dur: number, type: OscillatorType = "sine", vol = 0.2, slideTo?: number, delay = 0) {
  if (!ac || !master) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur: number, vol: number, freq: number, q = 1, type: BiquadFilterType = "bandpass", delay = 0) {
  if (!ac || !master || !noiseBuf) return;
  const t = ac.currentTime + delay;
  const s = ac.createBufferSource();
  s.buffer = noiseBuf;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.05);
}

export const sfx = {
  tap: () => tone(880, 0.06, "triangle", 0.08),
  clink: (pitch = 1) => {
    tone(2600 * pitch, 0.5, "sine", 0.12);
    tone(3900 * pitch, 0.35, "sine", 0.06);
    tone(5200 * pitch, 0.2, "sine", 0.03);
  },
  shatter: () => {
    noise(0.5, 0.5, 4200, 0.7, "highpass");
    noise(0.18, 0.4, 1800, 0.8);
    for (let i = 0; i < 7; i++) tone(2500 + Math.random() * 4000, 0.18 + Math.random() * 0.25, "sine", 0.05, undefined, Math.random() * 0.25);
  },
  thud: () => {
    tone(140, 0.18, "sine", 0.3, 60);
    noise(0.08, 0.2, 400, 1, "lowpass");
  },
  splash: () => noise(0.35, 0.25, 1200, 0.6),
  plop: () => tone(420, 0.12, "sine", 0.18, 900),
  chop: () => {
    noise(0.06, 0.4, 3000, 1.2);
    tone(220, 0.08, "square", 0.05, 110);
  },
  rattle: () => {
    noise(0.05, 0.25, 2600 + Math.random() * 1500, 2);
    tone(1800 + Math.random() * 900, 0.04, "sine", 0.04);
  },
  whoosh: () => noise(0.28, 0.18, 900, 0.5, "bandpass"),
  ding: () => {
    tone(1760, 0.9, "sine", 0.14);
    tone(3520, 0.5, "sine", 0.05);
  },
  pop: () => tone(600, 0.07, "sine", 0.15, 1400),
  tick: () => tone(1200, 0.03, "square", 0.04),
  success: () => {
    [0, 4, 7, 12].forEach((s, i) => tone(523.25 * Math.pow(2, s / 12), 0.22, "triangle", 0.12, undefined, i * 0.07));
  },
  perfect: () => {
    [0, 4, 7, 12, 16].forEach((s, i) => tone(659.25 * Math.pow(2, s / 12), 0.25, "sine", 0.13, undefined, i * 0.06));
    tone(2637, 0.6, "sine", 0.05, undefined, 0.3);
  },
  fail: () => {
    tone(330, 0.25, "sawtooth", 0.09, 160);
    tone(247, 0.4, "sawtooth", 0.08, 90, 0.18);
  },
  levelUp: () => [0, 3, 7, 10, 12].forEach((s, i) => tone(392 * Math.pow(2, s / 12), 0.18, "square", 0.06, undefined, i * 0.08)),
  gameOver: () => [12, 7, 3, 0].forEach((s, i) => tone(392 * Math.pow(2, s / 12), 0.35, "triangle", 0.11, undefined, i * 0.16)),
  pour: (on: boolean, intensity = 1) => {
    if (!ac || !master || !noiseBuf) return;
    if (on) {
      if (!pourSrc) {
        pourSrc = ac.createBufferSource();
        pourSrc.buffer = noiseBuf;
        pourSrc.loop = true;
        const f = ac.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 700;
        f.Q.value = 0.9;
        pourGain = ac.createGain();
        pourGain.gain.value = 0;
        pourSrc.connect(f).connect(pourGain).connect(master);
        pourSrc.start();
      }
      pourGain!.gain.setTargetAtTime(0.16 * intensity, ac.currentTime, 0.03);
    } else if (pourSrc && pourGain) {
      pourGain.gain.setTargetAtTime(0, ac.currentTime, 0.04);
      const s = pourSrc;
      pourSrc = null;
      setTimeout(() => {
        try { s.stop(); } catch { /* noop */ }
      }, 300);
    }
  },
};
export type Sfx = typeof sfx;
