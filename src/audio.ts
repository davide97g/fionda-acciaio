// Musica ed effetti generati con Web Audio: nessun file audio. Pioggia continua, tuoni, synth epico notturno.
let ctx: AudioContext | null = null;
let master: GainNode, musicBus: GainNode, sfxBus: GainNode, ambBus: GainNode;
let noiseBuf: AudioBuffer;
let muted = false;
let rev: ConvolverNode;

export function initAudio() {
  if (ctx) {
    if (ctx.state !== "running") void ctx.resume();
    return;
  }
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  ctx = new AudioContext();
  const unlock = ctx.createBufferSource();
  unlock.buffer = ctx.createBuffer(1, 1, 22050);
  unlock.connect(ctx.destination);
  unlock.start();
  void ctx.resume();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.55;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.3;
  musicBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.75;
  sfxBus.connect(master);
  ambBus = ctx.createGain();
  ambBus.gain.value = 0.16;
  ambBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // riverbero corto per dare spazio
  rev = ctx.createConvolver();
  const len = ctx.sampleRate * 2.2;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const ch = ir.getChannelData(c);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  rev.buffer = ir;
  const rg = ctx.createGain();
  rg.gain.value = 0.35;
  rev.connect(rg).connect(master);
  rain();
}

export function setMuted(m: boolean) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.03);
}
export const isMuted = () => muted;

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function env(g: GainNode, t: number, a: number, peak: number, dur: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function osc(bus: AudioNode, type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, a = 0.005, send = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, a, vol, dur);
  o.connect(g).connect(bus);
  if (send) {
    const s = ctx.createGain();
    s.gain.value = send;
    g.connect(s).connect(rev);
  }
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(bus: AudioNode, t: number, dur: number, vol: number, type: BiquadFilterType, f0: number, f1 = f0, q = 1, a = 0.003, send = 0) {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, t, a, vol, dur);
  s.connect(f).connect(g).connect(bus);
  if (send) {
    const sg = ctx.createGain();
    sg.gain.value = send;
    g.connect(sg).connect(rev);
  }
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
}

function rain() {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 2400;
  f.Q.value = 0.4;
  const f2 = ctx.createBiquadFilter();
  f2.type = "lowpass";
  f2.frequency.value = 500;
  const g2 = ctx.createGain();
  g2.gain.value = 0.9;
  s.connect(f).connect(ambBus);
  s.connect(f2).connect(g2).connect(ambBus);
  s.start();
}

export function thunder(dist = 0.5) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.15 + dist * 1.2;
  noise(ambBus, t, 2.8 + dist * 1.5, 1.6 - dist * 0.8, "lowpass", 900 - dist * 500, 80, 0.7, 0.02);
  noise(ambBus, t + 0.05, 0.4, 0.8 - dist * 0.6, "lowpass", 3000, 300, 0.5);
  osc(ambBus, "sine", 55, 32, t, 2.2, 0.5 - dist * 0.3, 0.05);
}

// ---------- musica ----------
let musicOn = false;
let nextBeat = 0;
let beat = 0;
let mode: "menu" | "w0" | "w1" = "menu";
let timer = 0;
const SCALES = {
  menu: { root: 45, bpm: 84, prog: [0, -4, -2, -7] },
  w0: { root: 45, bpm: 108, prog: [0, -4, 3, -2] },
  w1: { root: 42, bpm: 116, prog: [0, 3, -4, -2] },
};

export function music(m: "menu" | "w0" | "w1") {
  mode = m;
  if (!ctx) return;
  if (!musicOn) {
    musicOn = true;
    nextBeat = ctx.currentTime + 0.1;
    timer = window.setInterval(schedule, 50);
  }
}
export function stopMusic() {
  musicOn = false;
  clearInterval(timer);
}

function schedule() {
  if (!ctx || !musicOn) return;
  const sc = SCALES[mode];
  const spb = 60 / sc.bpm / 2; // crome
  while (nextBeat < ctx.currentTime + 0.2) {
    playStep(nextBeat, beat, sc, spb);
    nextBeat += spb;
    beat++;
  }
}

function playStep(t: number, b: number, sc: (typeof SCALES)["w0"], spb: number) {
  const bar = Math.floor(b / 8) % 4;
  const st = b % 8;
  const chord = sc.root + sc.prog[bar];
  const menu = mode === "menu";
  // basso pulsante in crome con filtro
  if (!ctx) return;
  {
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.value = hz(chord - 12 + (st === 7 ? 7 : 0));
    f.type = "lowpass";
    f.frequency.setValueAtTime(menu ? 300 : 900, t);
    f.frequency.exponentialRampToValueAtTime(120, t + spb * 0.9);
    f.Q.value = 6;
    env(g, t, 0.005, menu ? 0.22 : 0.32, spb * 0.95);
    o.connect(f).connect(g).connect(musicBus);
    o.start(t);
    o.stop(t + spb);
  }
  // tamburi: cassa sul 1 e 5, rullante sul 3 e 7 (gran cassa taiko nel mondo 2)
  if (!menu) {
    if (st === 0 || st === 4 || (st === 6 && bar === 3)) osc(musicBus, "sine", 140, 40, t, 0.35, 0.9);
    if (st === 2 || st === 6) noise(musicBus, t, 0.18, 0.35, "bandpass", 1800, 900, 0.8, 0.002, 0.3);
    noise(musicBus, t, 0.04, st % 2 ? 0.05 : 0.09, "highpass", 8000);
    if (mode === "w1" && st === 3) osc(musicBus, "sine", 90, 50, t, 0.4, 0.5);
  } else if (st === 0) osc(musicBus, "sine", 90, 40, t, 0.6, 0.5);
  // pad all'inizio della battuta
  if (st === 0) {
    for (const iv of [0, 3, 7, 12]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const f = ctx.createBiquadFilter();
      o.type = "sawtooth";
      o.detune.value = (Math.random() - 0.5) * 14;
      o.frequency.value = hz(chord + iv + 12);
      f.type = "lowpass";
      f.frequency.value = menu ? 900 : 1500;
      env(g, t, 0.4, 0.045, spb * 8);
      o.connect(f).connect(g).connect(musicBus);
      const s = ctx.createGain();
      s.gain.value = 0.6;
      g.connect(s).connect(rev);
      o.start(t);
      o.stop(t + spb * 8.2);
    }
  }
  // arpeggio luccicante
  if (!menu || st % 2 === 0) {
    const arp = [0, 7, 12, 15, 12, 7, 3, 7];
    osc(musicBus, "square", hz(chord + 24 + arp[st]), hz(chord + 24 + arp[st]), t, spb * 0.8, menu ? 0.025 : 0.035, 0.003, 0.5);
  }
  // tromba epica ogni 4 battute
  if (!menu && bar === 0 && st === 0 && (b / 32) % 2 < 1) {
    for (const [d, n, l] of [[0, 12, 3], [3, 15, 1], [4, 19, 4]] as const) osc(musicBus, "sawtooth", hz(chord + n), hz(chord + n), t + d * spb, l * spb, 0.06, 0.04, 0.6);
  }
}

// ---------- effetti ----------
const now = () => (ctx ? ctx.currentTime : 0);
let stretchT = 0;
export function stretch(k: number) {
  if (!ctx || now() - stretchT < 0.06) return;
  stretchT = now();
  osc(sfxBus, "triangle", 120 + k * 260, 140 + k * 300, now(), 0.07, 0.05 + k * 0.04);
  noise(sfxBus, now(), 0.06, 0.04, "bandpass", 600 + k * 1200, 800 + k * 1400, 6);
}
export function launch() {
  const t = now();
  noise(sfxBus, t, 0.5, 0.5, "bandpass", 500, 3000, 1.5, 0.01, 0.3);
  osc(sfxBus, "sawtooth", 90, 300, t, 0.25, 0.18);
  osc(sfxBus, "sine", 600, 1400, t + 0.05, 0.2, 0.08);
}
export function ability(mk: string) {
  const t = now();
  switch (mk) {
    case "recluta":
      osc(sfxBus, "square", 200, 60, t, 0.25, 0.3);
      noise(sfxBus, t, 0.25, 0.5, "lowpass", 2000, 200, 1);
      break;
    case "sciame":
      for (let i = 0; i < 3; i++) osc(sfxBus, "square", 900 + i * 300, 1800 + i * 200, t + i * 0.04, 0.12, 0.08);
      break;
    case "saetta":
      noise(sfxBus, t, 0.6, 0.6, "bandpass", 800, 5000, 2, 0.01, 0.3);
      osc(sfxBus, "sawtooth", 200, 900, t, 0.4, 0.12);
      break;
    case "cargo":
      osc(sfxBus, "square", 300, 150, t, 0.15, 0.15);
      noise(sfxBus, t, 0.4, 0.4, "highpass", 2000, 4000, 1);
      break;
    case "falce":
      for (let i = 0; i < 5; i++) noise(sfxBus, t + i * 0.08, 0.08, 0.3, "bandpass", 1500 + i * 200, 2500, 4);
      break;
    case "titano":
      osc(sfxBus, "sawtooth", 400, 50, t, 0.5, 0.25);
      noise(sfxBus, t, 0.5, 0.5, "bandpass", 300, 3000, 1.5);
      break;
  }
}
export function boom(big = 1) {
  const t = now();
  noise(sfxBus, t, 1.6 * big, 1.2, "lowpass", 3000, 100, 0.7, 0.002, 0.6);
  osc(sfxBus, "sine", 110, 30, t, 0.9, 0.9);
  noise(sfxBus, t, 0.15, 0.6, "highpass", 3000, 1000);
}
let hitT = 0;
export function hit(mat: string, p: number) {
  const t = now();
  if (t - hitT < 0.03) return;
  hitT = t;
  const v = Math.min(1, p / 25);
  switch (mat) {
    case "legno":
      osc(sfxBus, "triangle", 180 + Math.random() * 60, 90, t, 0.12, 0.25 * v + 0.05);
      noise(sfxBus, t, 0.1, 0.3 * v + 0.05, "bandpass", 900, 500, 3);
      break;
    case "vetro":
      for (let i = 0; i < 3; i++) osc(sfxBus, "sine", 2400 + Math.random() * 2400, 2000, t + i * 0.01, 0.2, 0.05 * v + 0.02);
      break;
    case "pietra":
      osc(sfxBus, "sine", 90, 50, t, 0.18, 0.4 * v + 0.08);
      noise(sfxBus, t, 0.15, 0.35 * v + 0.05, "lowpass", 900, 200, 1);
      break;
    case "kaiju":
      osc(sfxBus, "sawtooth", 500 + Math.random() * 200, 250, t, 0.15, 0.08 * v + 0.03);
      break;
    default:
      osc(sfxBus, "square", 160, 70, t, 0.1, 0.12 * v + 0.03);
      noise(sfxBus, t, 0.08, 0.2 * v, "bandpass", 1500, 800, 2);
  }
}
export function shatter(mat: string) {
  const t = now();
  if (mat === "vetro") {
    noise(sfxBus, t, 0.5, 0.45, "highpass", 4000, 7000, 1, 0.002, 0.4);
    for (let i = 0; i < 6; i++) osc(sfxBus, "sine", 2000 + Math.random() * 4000, 1500, t + Math.random() * 0.15, 0.25, 0.04);
  } else if (mat === "legno") {
    noise(sfxBus, t, 0.35, 0.5, "bandpass", 700, 300, 1.5);
    osc(sfxBus, "triangle", 140, 60, t, 0.3, 0.25);
  } else {
    noise(sfxBus, t, 0.6, 0.6, "lowpass", 1200, 150, 0.8, 0.002, 0.3);
    osc(sfxBus, "sine", 70, 35, t, 0.5, 0.5);
  }
}
export function kaijuHurt() {
  const t = now();
  osc(sfxBus, "sawtooth", 700, 400, t, 0.18, 0.08);
  osc(sfxBus, "square", 720, 380, t, 0.18, 0.04);
}
export function kaijuDie(boss = false) {
  const t = now();
  const f = boss ? 0.4 : 1;
  osc(sfxBus, "sawtooth", 900 * f, 120 * f, t, 0.5 * (boss ? 3 : 1), 0.12, 0.01, 0.4);
  osc(sfxBus, "square", 450 * f, 80 * f, t + 0.02, 0.45 * (boss ? 3 : 1), 0.06);
  noise(sfxBus, t, 0.3, 0.3, "bandpass", 1500, 400, 2);
  osc(sfxBus, "sine", 1200, 1800, t + 0.15, 0.12, 0.08);
}
export function splash() {
  noise(sfxBus, now(), 0.7, 0.35, "bandpass", 1200, 400, 0.8, 0.01, 0.3);
}
export function star(i: number) {
  const t = now();
  const n = [76, 79, 84][i] ?? 84;
  osc(sfxBus, "square", hz(n), hz(n), t, 0.35, 0.08, 0.005, 0.6);
  osc(sfxBus, "sine", hz(n + 12), hz(n + 12), t, 0.5, 0.08, 0.005, 0.6);
}
export function win() {
  const t = now();
  [0, 4, 7, 12, 16].forEach((n, i) => osc(sfxBus, "sawtooth", hz(57 + n), hz(57 + n), t + i * 0.1, 0.5, 0.08, 0.01, 0.5));
  osc(sfxBus, "sawtooth", hz(69), hz(69), t + 0.5, 1.2, 0.08, 0.05, 0.6);
}
export function lose() {
  const t = now();
  [0, -1, -3, -6].forEach((n, i) => osc(sfxBus, "sawtooth", hz(57 + n), hz(57 + n), t + i * 0.22, 0.4, 0.07, 0.01, 0.4));
}
export function click() {
  osc(sfxBus, "square", 900, 1300, now(), 0.05, 0.06);
}
