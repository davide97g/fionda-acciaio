// Disegno su canvas 2D: fondale dipinto in parallasse, costa, mare, fortezze, kaiju e mecha dipinti (Codex),
// pioggia, fulmini, schegge, polvere, esplosioni. Coordinate del mondo in metri, y in su.
import { type Sim, type Ent, MECHA, LAUNCH, ballistic } from "./sim";
import type { MechaKind, Mat } from "./levels";

export const IMG: Record<string, HTMLImageElement> = {};
const NAMES = ["recluta", "sciame", "saetta", "ordigno", "cargo", "falce", "titano", "k0", "k1", "k2", "k0h", "k1h", "k0x", "k1x", "k2x", "boss1", "boss2", "sling", "back1", "back2"];
export function loadArt(base = "./art/") {
  return Promise.all(
    NAMES.map(
      (n) =>
        new Promise<void>((res) => {
          const im = new Image();
          im.onload = () => {
            IMG[n] = im;
            res();
          };
          im.onerror = () => res();
          im.src = base + n + (n.startsWith("back") ? ".jpg" : ".png");
        }),
    ),
  );
}
const ok = (n: string) => IMG[n] && IMG[n].naturalWidth > 0;

export const SLING_H = 4.0;
export function slingTips() {
  const im = IMG.sling;
  const w = im ? (SLING_H * im.naturalWidth) / im.naturalHeight : 3.4;
  return { l: { x: -w / 2 + w * 0.16, y: SLING_H * 0.86 }, r: { x: -w / 2 + w * 0.84, y: SLING_H * 0.86 }, w };
}

// ---------- camera ----------
export class Cam {
  x = 14;
  y = 6;
  s = 20; // px per metro
  tx = 14;
  ty = 6;
  ts = 20;
  shake = 0;
  ox = 0;
  oy = 0;
  W = 800;
  H = 450;
  // rettangolo di mondo da far stare nello schermo
  fit(x0: number, x1: number, y0: number, y1: number) {
    const s = Math.min(this.W / (x1 - x0), this.H / (y1 - y0));
    this.ts = s;
    this.tx = (x0 + x1) / 2;
    // il terreno resta in basso
    this.ty = y0 + this.H / s / 2;
  }
  follow(x: number, y: number, viewW: number) {
    const s = this.W / viewW;
    this.ts = Math.min(s, this.H / 9);
    this.tx = x;
    this.ty = Math.max(-1.6 + this.H / this.ts / 2, y);
  }
  update(dt: number, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 3.2);
    this.x += (this.tx - this.x) * k;
    this.y += (this.ty - this.y) * k;
    this.s += (this.ts - this.s) * k;
    this.shake *= Math.exp(-dt * 7);
    const a = this.shake * 0.5;
    this.ox = (Math.random() - 0.5) * a;
    this.oy = (Math.random() - 0.5) * a;
  }
  sx(x: number) {
    return (x - this.x + this.ox) * this.s + this.W / 2;
  }
  sy(y: number) {
    return this.H / 2 - (y - this.y + this.oy) * this.s;
  }
  wx(px: number) {
    return (px - this.W / 2) / this.s + this.x - this.ox;
  }
  wy(py: number) {
    return (this.H / 2 - py) / this.s + this.y - this.oy;
  }
}

// ---------- effetti ----------
type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; k: "chip" | "shard" | "dust" | "spark" | "smoke" | "fire" | "drop" | "star" | "ring"; c: string; s: number; r: number; vr: number; g: number };
type Pop = { x: number; y: number; t: number; text: string; big: boolean };

export class Fx {
  ps: P[] = [];
  pops: Pop[] = [];
  flash = 0; // lampo del fulmine
  bolt: { pts: { x: number; y: number }[]; t: number } | null = null;
  boltIn = 3;
  white = 0; // lampo di un'esplosione
  trail: { x: number; y: number }[] = [];
  lastTrail: { x: number; y: number }[] = [];
  trailMk: MechaKind = "recluta";
  trailAge = 9;
  rainSeed = Array.from({ length: 260 }, () => [Math.random(), Math.random(), Math.random()]);
  onThunder: (d: number) => void = () => {};
  add(p: Partial<P> & { x: number; y: number }) {
    if (this.ps.length > 900) return;
    this.ps.push({ vx: 0, vy: 0, life: 1, max: 1, k: "dust", c: "#fff", s: 0.2, r: 0, vr: 0, g: 0, ...p } as P);
  }
  pop(x: number, y: number, text: string, big = false) {
    this.pops.push({ x, y, t: 0, text, big });
  }
  debris(x: number, y: number, w: number, h: number, a: number, mat: Mat, vx: number, vy: number) {
    const col = MATCOL[mat];
    const n = Math.min(26, 6 + Math.round(w * h * 10));
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i < n; i++) {
      const u = (Math.random() - 0.5) * w, v = (Math.random() - 0.5) * h;
      const px = x + u * ca - v * sa, py = y + u * sa + v * ca;
      const sp = 2 + Math.random() * 6;
      const an = Math.random() * Math.PI * 2;
      this.add({
        x: px,
        y: py,
        vx: vx * 0.4 + Math.cos(an) * sp,
        vy: vy * 0.4 + Math.sin(an) * sp + 3,
        life: 1 + Math.random() * 1.2,
        max: 2.2,
        k: mat === "vetro" ? "shard" : "chip",
        c: col[Math.floor(Math.random() * col.length)],
        s: 0.08 + Math.random() * (mat === "pietra" ? 0.26 : 0.18),
        r: Math.random() * 6,
        vr: (Math.random() - 0.5) * 18,
        g: 14,
      });
    }
    for (let i = 0; i < 5; i++)
      this.add({ x: x + (Math.random() - 0.5) * w, y: y + (Math.random() - 0.5) * h, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.2, life: 1.1, max: 1.1, k: "dust", c: mat === "vetro" ? "#bfefff" : mat === "legno" ? "#8a6a4a" : "#9aa0b0", s: 0.5 + Math.random() * 0.6, g: -0.3 });
  }
  boom(x: number, y: number, r: number) {
    this.white = Math.max(this.white, 0.7);
    this.add({ x, y, k: "ring", life: 0.45, max: 0.45, s: r, c: "#ffe2a8" });
    for (let i = 0; i < 26; i++) {
      const an = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 12;
      this.add({ x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, k: "fire", life: 0.3 + Math.random() * 0.5, max: 0.8, s: 0.6 + Math.random() * 0.9, c: Math.random() < 0.5 ? "#ffb347" : "#ff5a2a", g: -2 });
      this.add({ x, y, vx: Math.cos(an) * sp * 1.6, vy: Math.sin(an) * sp * 1.6 + 2, k: "spark", life: 0.4 + Math.random() * 0.6, max: 1, s: 0.05, c: "#fff1b0", g: 12 });
    }
    for (let i = 0; i < 14; i++) {
      const an = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3;
      this.add({ x: x + Math.cos(an) * r * 0.3, y: y + Math.sin(an) * r * 0.3, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp + 1, k: "smoke", life: 1.5 + Math.random(), max: 2.5, s: 0.9 + Math.random() * 0.8, c: "#2a2a38", g: -0.8 });
    }
  }
  kaijuPoof(x: number, y: number, r: number) {
    for (let i = 0; i < 18; i++) {
      const an = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 4;
      this.add({ x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, k: "smoke", life: 0.8 + Math.random() * 0.6, max: 1.4, s: r * (0.5 + Math.random() * 0.6), c: i % 3 ? "#6fd9a8" : "#b48ee8", g: -1 });
    }
    for (let i = 0; i < 10; i++) {
      const an = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 5;
      this.add({ x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp + 2, k: "star", life: 0.9, max: 0.9, s: 0.22, c: "#fff27a", g: 6, vr: 8 });
    }
  }
  sparks(x: number, y: number, n: number, c = "#bff6ff") {
    for (let i = 0; i < n; i++) {
      const an = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 7;
      this.add({ x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp + 2, k: "spark", life: 0.25 + Math.random() * 0.4, max: 0.6, s: 0.04, c, g: 10 });
    }
  }
  splash(x: number, p: number) {
    for (let i = 0; i < 16 + p * 10; i++)
      this.add({ x: x + (Math.random() - 0.5) * p, y: 0, vx: (Math.random() - 0.5) * 5, vy: 4 + Math.random() * 7, k: "drop", life: 1, max: 1, s: 0.08 + Math.random() * 0.1, c: "#bfe9ff", g: 14 });
  }
  update(dt: number, cam: Cam) {
    for (const p of this.ps) {
      p.life -= dt;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += p.vr * dt;
      if ((p.k === "chip" || p.k === "shard") && p.y < 0.05 && p.vy < 0) {
        p.y = 0.05;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vr *= 0.5;
      }
      if (p.k === "smoke" || p.k === "dust") {
        p.vx *= 1 - dt * 1.5;
        p.vy *= 1 - dt * 1.5;
      }
    }
    this.ps = this.ps.filter((p) => p.life > 0);
    for (const q of this.pops) q.t += dt;
    this.pops = this.pops.filter((q) => q.t < 1.3);
    this.white = Math.max(0, this.white - dt * 2.5);
    this.trailAge += dt;
    // fulmini
    this.boltIn -= dt;
    if (this.boltIn <= 0) {
      this.boltIn = 4 + Math.random() * 9;
      this.strike(cam);
    }
    if (this.bolt) {
      this.bolt.t -= dt;
      if (this.bolt.t <= 0) this.bolt = null;
    }
    this.flash = Math.max(0, this.flash - dt * 1.8);
  }
  strike(cam: Cam, near = Math.random()) {
    const x0 = cam.W * (0.15 + Math.random() * 0.7);
    const pts = [{ x: x0, y: -10 }];
    let x = x0, y = -10;
    const bottom = cam.H * (0.4 + Math.random() * 0.25);
    while (y < bottom) {
      y += 12 + Math.random() * 26;
      x += (Math.random() - 0.5) * 50;
      pts.push({ x, y });
    }
    this.bolt = { pts, t: 0.28 };
    this.flash = 0.6 + (1 - near) * 0.5;
    this.onThunder(near);
  }
}

const MATCOL: Record<Mat, string[]> = {
  legno: ["#b9783c", "#8e5427", "#d6995a", "#6b3d1d"],
  vetro: ["#a8ecff", "#6fd2ff", "#e4fbff"],
  pietra: ["#8b92a4", "#6c7386", "#a9afbe", "#565c6e"],
  bidone: ["#7dff6a", "#2d6b2a", "#ffd23a"],
};

// ---------- texture dei blocchi (cache a 64 px/m) ----------
const PPM = 64;
const texCache = new Map<string, HTMLCanvasElement>();
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function blockTex(e: Ent, stage: number): HTMLCanvasElement {
  const key = `${e.mat}|${e.shape}|${e.w.toFixed(2)}|${e.h.toFixed(2)}|${stage}|${e.vertices ? e.vertices[2].x > 0 : ""}`;
  let c = texCache.get(key);
  if (c) return c;
  const pad = 6;
  const W = Math.ceil(e.w * PPM) + pad * 2, H = Math.ceil(e.h * PPM) + pad * 2;
  c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  seed = Math.floor(e.w * 1000 + e.h * 77 + stage * 13) || 7;
  const w = e.w * PPM, h = e.h * PPM;
  g.translate(W / 2, H / 2);
  const path = new Path2D();
  if (e.shape === "ball") path.arc(0, 0, w / 2, 0, Math.PI * 2);
  else if (e.shape === "tri" && e.vertices) {
    const v = e.vertices;
    path.moveTo(v[0].x * PPM, -v[0].y * PPM);
    path.lineTo(v[1].x * PPM, -v[1].y * PPM);
    path.lineTo(v[2].x * PPM, -v[2].y * PPM);
    path.closePath();
  } else {
    const r = Math.min(6, Math.min(w, h) * 0.18);
    path.roundRect(-w / 2, -h / 2, w, h, r);
  }
  g.save();
  g.clip(path);
  const m = e.mat!;
  if (m === "legno") {
    const gr = g.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, "#d99a55");
    gr.addColorStop(1, "#8a4f22");
    g.fillStyle = gr;
    g.fillRect(-w / 2, -h / 2, w, h);
    const along = w >= h;
    g.strokeStyle = "rgba(70,32,10,0.45)";
    g.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      if (along) {
        const y = -h / 2 + rnd() * h;
        g.moveTo(-w / 2, y);
        g.bezierCurveTo(-w / 6, y + (rnd() - 0.5) * 6, w / 6, y + (rnd() - 0.5) * 6, w / 2, y);
      } else {
        const x = -w / 2 + rnd() * w;
        g.moveTo(x, -h / 2);
        g.bezierCurveTo(x + (rnd() - 0.5) * 6, -h / 6, x + (rnd() - 0.5) * 6, h / 6, x, h / 2);
      }
      g.stroke();
    }
    // nodi e bulloni
    g.fillStyle = "#3a2a2a";
    const bolts = along ? [[-w / 2 + 9, 0], [w / 2 - 9, 0]] : [[0, -h / 2 + 9], [0, h / 2 - 9]];
    if (Math.min(w, h) > 14) for (const [bx, by] of bolts) {
      g.beginPath();
      g.arc(bx, by, 3.2, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(255,230,180,0.35)";
    g.fillRect(-w / 2, -h / 2, w, 3);
  } else if (m === "vetro") {
    const gr = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    gr.addColorStop(0, "rgba(150,235,255,0.75)");
    gr.addColorStop(0.5, "rgba(60,150,220,0.45)");
    gr.addColorStop(1, "rgba(120,220,255,0.7)");
    g.fillStyle = gr;
    g.fillRect(-w / 2, -h / 2, w, h);
    g.strokeStyle = "rgba(255,255,255,0.75)";
    g.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      const o = (rnd() - 0.5) * Math.max(w, h);
      g.beginPath();
      g.moveTo(o - h, -h / 2 - 2);
      g.lineTo(o - h + Math.min(w, h) * 0.8, h / 2 + 2);
      g.stroke();
    }
    g.strokeStyle = "rgba(200,250,255,0.9)";
    g.lineWidth = 2;
    g.strokeRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
  } else if (m === "pietra") {
    const gr = g.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, "#a5acbb");
    gr.addColorStop(1, "#5d6375");
    g.fillStyle = gr;
    g.fillRect(-w / 2, -h / 2, w, h);
    for (let i = 0; i < (w * h) / 40; i++) {
      g.fillStyle = rnd() < 0.5 ? "rgba(40,44,60,0.25)" : "rgba(220,225,240,0.18)";
      g.beginPath();
      g.arc(-w / 2 + rnd() * w, -h / 2 + rnd() * h, 1 + rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // conci
    g.strokeStyle = "rgba(35,38,52,0.55)";
    g.lineWidth = 2;
    const cell = 38;
    if (e.shape === "box" && Math.max(w, h) > cell * 1.4) {
      if (w >= h) for (let x = -w / 2 + cell; x < w / 2 - 8; x += cell + rnd() * 10) g.beginPath(), g.moveTo(x, -h / 2), g.lineTo(x, h / 2), g.stroke();
      else for (let y = -h / 2 + cell; y < h / 2 - 8; y += cell + rnd() * 10) g.beginPath(), g.moveTo(-w / 2, y), g.lineTo(w / 2, y), g.stroke();
    }
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.fillRect(-w / 2, -h / 2, w, 3);
  } else {
    // bidone tossico
    const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    gr.addColorStop(0, "#1c4a1f");
    gr.addColorStop(0.45, "#3fae3a");
    gr.addColorStop(1, "#163a19");
    g.fillStyle = gr;
    g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = "#1a1d2a";
    for (const y of [-h / 2 + 6, h / 2 - 10]) g.fillRect(-w / 2, y, w, 4);
    // strisce di pericolo
    g.save();
    g.beginPath();
    g.rect(-w / 2, -h * 0.12, w, h * 0.24);
    g.clip();
    g.fillStyle = "#ffd23a";
    g.fillRect(-w / 2, -h * 0.12, w, h * 0.24);
    g.fillStyle = "#141420";
    for (let x = -w; x < w; x += 14) {
      g.beginPath();
      g.moveTo(x, -h * 0.12);
      g.lineTo(x + 7, -h * 0.12);
      g.lineTo(x + 7 + h * 0.24, h * 0.12);
      g.lineTo(x + h * 0.24, h * 0.12);
      g.fill();
    }
    g.restore();
    g.fillStyle = "rgba(170,255,140,0.9)";
    g.beginPath();
    g.arc(0, -h * 0.32, 5, 0, Math.PI * 2);
    g.fill();
  }
  // crepe
  if (stage > 0) {
    g.strokeStyle = m === "vetro" ? "rgba(255,255,255,0.9)" : "rgba(20,14,24,0.75)";
    g.lineWidth = m === "vetro" ? 1.5 : 2.2;
    for (let i = 0; i < stage * 2 + 1; i++) {
      let x = (rnd() - 0.5) * w * 0.8, y = (rnd() - 0.5) * h * 0.8;
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += (rnd() - 0.5) * 22;
        y += (rnd() - 0.5) * 22;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  g.restore();
  // contorno spesso + luce al neon sul bordo
  g.lineJoin = "round";
  g.strokeStyle = "#141127";
  g.lineWidth = 4;
  g.stroke(path);
  g.strokeStyle = m === "vetro" ? "rgba(190,250,255,0.9)" : "rgba(120,240,255,0.35)";
  g.lineWidth = 1.4;
  g.save();
  g.translate(0, 1.5);
  g.restore();
  texCache.set(key, c);
  return c;
}

// ---------- fondali ----------
function drawSky(g: CanvasRenderingContext2D, cam: Cam, world: number, t: number) {
  const W = cam.W, H = cam.H;
  const im = IMG[world ? "back2" : "back1"];
  if (im && im.naturalWidth) {
    const sc = Math.max((W * 1.25) / im.naturalWidth, (H * 1.08) / im.naturalHeight);
    const iw = im.naturalWidth * sc, ih = im.naturalHeight * sc;
    // parallasse lenta: lo sfondo scorre poco
    const px = -((cam.x - 10) * cam.s * 0.06) - (iw - W) / 2;
    const py = H - ih + (cam.y - 6) * cam.s * 0.04;
    g.drawImage(im, Math.max(W - iw, Math.min(0, px)), Math.min(0, Math.max(H - ih, py)), iw, ih);
  } else {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "#070a18");
    gr.addColorStop(0.7, "#1a2440");
    gr.addColorStop(1, "#2a1a3a");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  // velo scuro per staccare il gioco dal fondale
  g.fillStyle = "rgba(6,10,24,0.28)";
  g.fillRect(0, 0, W, H);
  void t;
}

function drawBolt(g: CanvasRenderingContext2D, fx: Fx) {
  if (!fx.bolt) return;
  const a = Math.min(1, fx.bolt.t / 0.1);
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const [lw, c] of [[10, `rgba(120,200,255,${0.25 * a})`], [4, `rgba(180,230,255,${0.6 * a})`], [1.6, `rgba(255,255,255,${a})`]] as const) {
    g.strokeStyle = c;
    g.lineWidth = lw;
    g.beginPath();
    fx.bolt.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.stroke();
  }
  g.restore();
}

function drawGround(g: CanvasRenderingContext2D, cam: Cam, sim: Sim, t: number) {
  const W = cam.W, H = cam.H;
  const sea = sim.level.sea ?? 60;
  const y0 = cam.sy(0);
  const xEnd = Math.min(W + 10, cam.sx(sea));
  // costa rocciosa
  const gr = g.createLinearGradient(0, y0, 0, y0 + 3 * cam.s);
  gr.addColorStop(0, "#2b3247");
  gr.addColorStop(0.15, "#1a2033");
  gr.addColorStop(1, "#0a0d18");
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(-10, y0);
  g.lineTo(xEnd, y0);
  // bordo della scogliera frastagliato
  for (let i = 0; i < 8; i++) g.lineTo(xEnd + Math.sin(i * 2.3) * 0.4 * cam.s - i * 0.15 * cam.s, y0 + (i / 7) * 3.2 * cam.s);
  g.lineTo(-10, H + 10);
  g.closePath();
  g.fill();
  // ciottoli e fessure (deterministici sulla x del mondo)
  const step = 1.3;
  const wx0 = Math.floor(cam.wx(0) / step) * step;
  for (let x = wx0; x < Math.min(cam.wx(W), sea); x += step) {
    const h = Math.sin(x * 12.9898) * 43758.5453;
    const f = h - Math.floor(h);
    g.fillStyle = f > 0.5 ? "rgba(70,84,120,0.35)" : "rgba(0,0,0,0.25)";
    g.beginPath();
    g.ellipse(cam.sx(x + f), y0 + (0.25 + f * 0.9) * cam.s, (0.2 + f * 0.35) * cam.s, (0.08 + f * 0.12) * cam.s, 0, 0, Math.PI * 2);
    g.fill();
  }
  // bordo bagnato che riflette il neon
  g.strokeStyle = "rgba(110,230,255,0.55)";
  g.lineWidth = Math.max(1.5, cam.s * 0.06);
  g.beginPath();
  g.moveTo(-10, y0 + 1);
  g.lineTo(xEnd, y0 + 1);
  g.stroke();
  g.strokeStyle = "rgba(255,80,170,0.25)";
  g.lineWidth = Math.max(1, cam.s * 0.03);
  g.beginPath();
  g.moveTo(-10, y0 + cam.s * 0.12);
  g.lineTo(xEnd, y0 + cam.s * 0.12);
  g.stroke();
  // piattaforme di roccia
  for (const p of sim.level.ground ?? []) {
    const x0 = cam.sx(p.x0), x1 = cam.sx(p.x1), top = cam.sy(p.h);
    const pg = g.createLinearGradient(0, top, 0, y0);
    pg.addColorStop(0, "#3a4360");
    pg.addColorStop(0.2, "#262d44");
    pg.addColorStop(1, "#151a2a");
    g.fillStyle = pg;
    g.beginPath();
    g.moveTo(x0 - cam.s * 0.25, y0);
    const n = 6;
    for (let i = 0; i <= n; i++) g.lineTo(x0 + Math.sin(i * 1.7 + p.x0) * cam.s * 0.12 - (i / n) * 0 , y0 - ((y0 - top) * i) / n);
    g.lineTo(x1, top);
    for (let i = n; i >= 0; i--) g.lineTo(x1 + Math.sin(i * 2.1 + p.x1) * cam.s * 0.12, y0 - ((y0 - top) * i) / n);
    g.lineTo(x1 + cam.s * 0.25, y0);
    g.closePath();
    g.fill();
    g.strokeStyle = "#0d1020";
    g.lineWidth = 3;
    g.stroke();
    // strati di roccia
    g.strokeStyle = "rgba(0,0,0,0.3)";
    g.lineWidth = 2;
    for (let k = 1; k < 4; k++) {
      const yy = top + ((y0 - top) * k) / 4;
      g.beginPath();
      g.moveTo(x0 + 4, yy);
      g.lineTo(x1 - 4, yy + Math.sin(k + p.x0) * 4);
      g.stroke();
    }
    g.strokeStyle = "rgba(110,230,255,0.6)";
    g.lineWidth = Math.max(1.5, cam.s * 0.05);
    g.beginPath();
    g.moveTo(x0, top + 1);
    g.lineTo(x1, top + 1);
    g.stroke();
  }
  void t;
}

// mare in primo piano: onde che si infrangono sotto la costa
function drawSea(g: CanvasRenderingContext2D, cam: Cam, t: number, front: boolean) {
  const W = cam.W, H = cam.H;
  const base = front ? -1.4 : -0.6;
  const layers = front ? [[0, "#0b2a44", 0.55], [0.5, "#06192c", 0.9]] : [[0, "#123a5a", 0.4]];
  for (const [off, col, amp] of layers as [number, string, number][]) {
    const yb = base - off;
    if (cam.sy(yb + 1) > H) continue;
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, H);
    for (let px = 0; px <= W + 20; px += 16) {
      const x = cam.wx(px);
      const y = yb + Math.sin(x * 0.55 + t * 1.6 + off * 3) * amp * 0.5 + Math.sin(x * 1.3 - t * 2.3) * amp * 0.25;
      g.lineTo(px, cam.sy(y));
    }
    g.lineTo(W, H);
    g.closePath();
    g.fill();
    // schiuma
    g.strokeStyle = "rgba(200,240,255,0.35)";
    g.lineWidth = Math.max(1, cam.s * 0.05);
    g.beginPath();
    for (let px = 0; px <= W + 20; px += 16) {
      const x = cam.wx(px);
      const y = yb + Math.sin(x * 0.55 + t * 1.6 + off * 3) * amp * 0.5 + Math.sin(x * 1.3 - t * 2.3) * amp * 0.25;
      px ? g.lineTo(px, cam.sy(y)) : g.moveTo(px, cam.sy(y));
    }
    g.stroke();
  }
}

function lerp(a: number, b: number, k: number) {
  return a + (b - a) * k;
}
function lerpAng(a: number, b: number, k: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

function drawSprite(g: CanvasRenderingContext2D, name: string, x: number, y: number, a: number, w: number, sx = 1, sy = 1, flipX = false) {
  const im = IMG[name];
  if (!im || !im.naturalWidth) return false;
  const h = (w * im.naturalHeight) / im.naturalWidth;
  g.save();
  g.translate(x, y);
  g.rotate(-a);
  g.scale(flipX ? -sx : sx, sy);
  g.drawImage(im, -w / 2, -h / 2, w, h);
  g.restore();
  return true;
}

export function mechaSpriteW(mk: MechaKind, r: number) {
  return r * (mk === "saetta" ? 2.9 : mk === "falce" ? 2.7 : 2.55);
}

function kaijuSprite(e: Ent) {
  if (e.boss) return `boss${e.boss}`;
  const hurt = e.hp < e.maxHp * 0.55;
  const s = e.size ?? 0;
  if (e.helm && s < 2) return s === 0 ? "k0h" : "k1h";
  return `k${s}${hurt ? "x" : ""}`;
}

export type View = {
  pull: { x: number; y: number } | null; // dove sta il mecha tirato (mondo), null = a riposo
  aiming: boolean; // fionda carica
  next: MechaKind | null;
  queue: MechaKind[]; // in attesa a terra
  preview: { angle: number; power: number } | null;
  world: number;
  t: number;
  hop: number; // 0..1 salto del mecha sulla fionda
};

export function draw(g: CanvasRenderingContext2D, cam: Cam, sim: Sim, fx: Fx, alpha: number, v: View) {
  const W = cam.W, H = cam.H;
  const t = v.t;
  drawSky(g, cam, v.world, t);
  drawBolt(g, fx);
  drawSea(g, cam, t, false);
  drawGround(g, cam, sim, t);

  const S = cam.s;
  // fionda (dietro) + elastico dietro
  const tips = slingTips();
  const restX = LAUNCH.x, restY = LAUNCH.y;
  const bandP = v.pull ?? { x: restX, y: restY };
  const band = (tip: { x: number; y: number }, back: boolean) => {
    g.save();
    g.globalCompositeOperation = "lighter";
    const k = v.pull ? 1 : 0.6;
    for (const [lw, c] of [[0.36, `rgba(60,220,255,${0.25 * k})`], [0.16, `rgba(120,240,255,${0.8 * k})`], [0.06, "rgba(240,255,255,0.95)"]] as const) {
      g.strokeStyle = c;
      g.lineWidth = lw * S * (back ? 0.85 : 1);
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(cam.sx(tip.x), cam.sy(tip.y));
      g.lineTo(cam.sx(bandP.x), cam.sy(bandP.y));
      g.stroke();
    }
    g.restore();
  };
  const slingX = cam.sx(0), slingTop = cam.sy(SLING_H), slingBot = cam.sy(0);
  if (ok("sling")) {
    const im = IMG.sling;
    const h = slingBot - slingTop + S * 0.3;
    const w = (h * im.naturalWidth) / im.naturalHeight;
    g.drawImage(im, slingX - w / 2, slingTop, w, h);
  } else {
    g.strokeStyle = "#5a6070";
    g.lineWidth = S * 0.5;
    g.beginPath();
    g.moveTo(slingX, slingBot);
    g.lineTo(slingX, cam.sy(2));
    g.lineTo(cam.sx(tips.l.x), cam.sy(tips.l.y));
    g.moveTo(slingX, cam.sy(2));
    g.lineTo(cam.sx(tips.r.x), cam.sy(tips.r.y));
    g.stroke();
  }
  if (v.aiming) band(tips.r, true);

  // mecha in fila a terra
  v.queue.forEach((mk, i) => {
    const r = MECHA[mk].r;
    const x = -2.6 - i * 1.35 - (mk === "titano" ? 0.4 : 0);
    const bob = Math.abs(Math.sin(t * 3 + i)) * 0.08;
    drawSprite(g, mk, cam.sx(x), cam.sy(r + bob), 0, mechaSpriteW(mk, r) * S);
  });
  // mecha sulla fionda (con saltello quando arriva)
  if (v.aiming && v.next) {
    const r = MECHA[v.next].r;
    const p = v.pull ?? { x: restX, y: restY };
    let x = p.x, y = p.y;
    if (v.hop < 1) {
      const k = v.hop;
      x = lerp(-2.6, restX, k);
      y = lerp(r, restY, k) + Math.sin(k * Math.PI) * 2;
    }
    const ang = v.pull ? Math.atan2(restY - p.y, restX - p.x) : 0;
    drawSprite(g, v.next, cam.sx(x), cam.sy(y), v.pull ? ang : 0, mechaSpriteW(v.next, r) * S);
  }
  if (v.aiming) band(tips.l, false);

  // anteprima traiettoria (i primi metri, come un mirino)
  if (v.preview) {
    g.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 1; i < 16; i++) {
      const tt = i * 0.075;
      const p = ballistic(v.preview.angle, v.preview.power, tt);
      if (p.y < 0) break;
      const rr = Math.max(1.5, S * 0.09 * (1 - i / 22));
      g.globalAlpha = 1 - i / 17;
      g.beginPath();
      g.arc(cam.sx(p.x), cam.sy(p.y), rr, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  // scia del tiro precedente: pallini bianchi
  g.fillStyle = "rgba(255,255,255,0.5)";
  for (const tr of [fx.lastTrail, fx.trail])
  for (let i = 0; i < tr.length; i += 3) {
    const p = tr[i];
    g.beginPath();
    g.arc(cam.sx(p.x), cam.sy(p.y), Math.max(1.2, S * 0.06), 0, Math.PI * 2);
    g.fill();
  }
  // scia al neon del mecha in volo
  if (fx.trail.length > 2 && fx.trailAge < 0.35) {
    const fade = 1 - fx.trailAge / 0.35;
    g.save();
    g.globalCompositeOperation = "lighter";
    const col = MECHA[fx.trailMk].glow;
    const n = fx.trail.length;
    for (let i = Math.max(1, n - 26); i < n; i++) {
      const a = fx.trail[i - 1], b = fx.trail[i];
      const k = (i - (n - 26)) / 26;
      g.strokeStyle = col;
      g.globalAlpha = Math.max(0, k) * 0.5 * fade;
      g.lineWidth = S * 0.35 * Math.max(0.1, k);
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(cam.sx(a.x), cam.sy(a.y));
      g.lineTo(cam.sx(b.x), cam.sy(b.y));
      g.stroke();
    }
    g.restore();
  }

  // corpi
  for (const e of sim.ents) {
    const p = e.body.getPosition();
    const x = cam.sx(lerp(e.prev.x, p.x, alpha));
    const y = cam.sy(lerp(e.prev.y, p.y, alpha));
    const a = lerpAng(e.prev.a, e.body.getAngle(), alpha);
    const rad = Math.max(e.w, e.h) * S;
    if (x < -rad * 2 || x > W + rad * 2 || y < -rad * 3 || y > H + rad * 2) continue;
    if (e.kind === "block") {
      const ratio = e.hp / e.maxHp;
      const stage = ratio > 0.66 ? 0 : ratio > 0.33 ? 1 : 2;
      const tex = blockTex(e, stage);
      const sc = S / PPM;
      g.save();
      g.translate(x, y);
      g.rotate(-a);
      g.drawImage(tex, (-tex.width / 2) * sc, (-tex.height / 2) * sc, tex.width * sc, tex.height * sc);
      if (e.mat === "bidone") {
        g.globalCompositeOperation = "lighter";
        const gl = g.createRadialGradient(0, 0, 0, 0, 0, S * 1.2);
        gl.addColorStop(0, `rgba(120,255,100,${0.25 + Math.sin(t * 5) * 0.08})`);
        gl.addColorStop(1, "rgba(120,255,100,0)");
        g.fillStyle = gl;
        g.fillRect(-S * 1.2, -S * 1.2, S * 2.4, S * 2.4);
      }
      g.restore();
    } else if (e.kind === "kaiju") {
      const hurtRecent = sim.step - e.lastHurt < 12;
      const breathe = 1 + Math.sin(t * 2.6 + e.id) * 0.03;
      const jx = hurtRecent ? (Math.random() - 0.5) * S * 0.12 : 0;
      const name = kaijuSprite(e);
      const w = e.boss ? e.r * (e.boss === 1 ? 3.1 : 2.5) * S : e.r * 2.55 * S;
      // ombra di luce neon sotto il boss
      if (e.boss) {
        g.save();
        g.globalCompositeOperation = "lighter";
        const gl = g.createRadialGradient(x, y, 0, x, y, e.r * S * 2);
        gl.addColorStop(0, e.boss === 1 ? "rgba(255,60,200,0.28)" : "rgba(80,170,255,0.3)");
        gl.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gl;
        g.fillRect(x - e.r * S * 2, y - e.r * S * 2, e.r * S * 4, e.r * S * 4);
        g.restore();
      }
      if (!drawSprite(g, name, x + jx, y - e.r * S * 0.05, a * 0.5, w, breathe, 2 - breathe)) {
        g.fillStyle = ["#2fa79a", "#8a5ad8", "#6aa83a"][e.size ?? 0];
        g.beginPath();
        g.arc(x, y, e.r * S, 0, Math.PI * 2);
        g.fill();
      }
      // elmetto per il grassone (il foglio non ce l'ha)
      if (e.helm && (e.size ?? 0) === 2) {
        g.save();
        g.translate(x, y);
        g.rotate(-a * 0.5);
        g.fillStyle = e.helm === 2 ? "#7b7f8c" : "#9a9488";
        g.strokeStyle = "#141127";
        g.lineWidth = S * 0.06;
        g.beginPath();
        g.ellipse(-e.r * S * 0.25, -e.r * S * 0.62, e.r * S * 0.62, e.r * S * 0.38, -0.15, Math.PI, Math.PI * 2);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      }
      if (hurtRecent) {
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.35;
        drawSprite(g, name, x + jx, y, a * 0.5, w);
        g.restore();
      }
    } else if (e.kind === "mecha") {
      const mk = e.mk!;
      const flip = mk === "falce" && e.used;
      if (!drawSprite(g, mk, x, y, a, mechaSpriteW(mk, e.r) * S, 1, 1, flip)) {
        g.fillStyle = MECHA[mk].color;
        g.beginPath();
        g.arc(x, y, e.r * S, 0, Math.PI * 2);
        g.fill();
      }
      if (mk === "ordigno" && e.impactStep !== undefined && !e.used) {
        const k = (sim.step - e.impactStep) / 96;
        g.save();
        g.globalCompositeOperation = "lighter";
        g.fillStyle = `rgba(255,120,40,${0.3 + 0.4 * Math.abs(Math.sin(k * k * 30))})`;
        g.beginPath();
        g.arc(x, y, e.r * S * 1.2, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    } else if (e.kind === "mine") {
      g.save();
      g.translate(x, y);
      g.rotate(-a);
      g.fillStyle = "#23252f";
      g.strokeStyle = "#141127";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, e.r * S * 1.1, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = Math.sin(t * 20) > 0 ? "#ff8a1f" : "#5a2a10";
      g.beginPath();
      g.arc(0, 0, e.r * S * 0.35, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  // particelle
  for (const p of fx.ps) {
    const x = cam.sx(p.x), y = cam.sy(p.y);
    const k = p.life / p.max;
    const s = p.s * S;
    if (p.k === "chip" || p.k === "shard") {
      g.save();
      g.translate(x, y);
      g.rotate(p.r);
      g.globalAlpha = Math.min(1, k * 3);
      g.fillStyle = p.c;
      if (p.k === "shard") {
        g.beginPath();
        g.moveTo(-s, s * 0.6);
        g.lineTo(s, s * 0.3);
        g.lineTo(0, -s);
        g.closePath();
        g.fill();
        g.strokeStyle = "rgba(255,255,255,0.8)";
        g.lineWidth = 1;
        g.stroke();
      } else {
        g.fillRect(-s, -s * 0.5, s * 2, s);
        g.strokeStyle = "#141127";
        g.lineWidth = 1.2;
        g.strokeRect(-s, -s * 0.5, s * 2, s);
      }
      g.restore();
    } else if (p.k === "dust" || p.k === "smoke") {
      g.globalAlpha = k * (p.k === "smoke" ? 0.55 : 0.35);
      g.fillStyle = p.c;
      g.beginPath();
      g.arc(x, y, s * (1.6 - k * 0.6), 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
  }
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const p of fx.ps) {
    const x = cam.sx(p.x), y = cam.sy(p.y);
    const k = p.life / p.max;
    const s = p.s * S;
    if (p.k === "spark") {
      g.strokeStyle = p.c;
      g.globalAlpha = k;
      g.lineWidth = Math.max(1, s);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - p.vx * 0.03 * S, y + p.vy * 0.03 * S);
      g.stroke();
    } else if (p.k === "fire") {
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, `rgba(255,240,200,${k})`);
      gr.addColorStop(0.4, p.c);
      gr.addColorStop(1, "rgba(255,60,20,0)");
      g.globalAlpha = k;
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, s, 0, Math.PI * 2);
      g.fill();
    } else if (p.k === "ring") {
      const rr = (1 - k) * s * S * 1.1;
      g.globalAlpha = k;
      g.strokeStyle = p.c;
      g.lineWidth = S * 0.35 * k;
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.stroke();
    } else if (p.k === "star") {
      g.globalAlpha = k;
      g.fillStyle = p.c;
      g.save();
      g.translate(x, y);
      g.rotate(p.r);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? s * 0.4 : s;
        g.lineTo(Math.cos((i * Math.PI) / 5) * rr, Math.sin((i * Math.PI) / 5) * rr);
      }
      g.fill();
      g.restore();
    } else if (p.k === "drop") {
      g.globalAlpha = k * 0.8;
      g.fillStyle = p.c;
      g.fillRect(x, y, Math.max(1.5, s), Math.max(3, s * 2.5));
    }
  }
  g.restore();
  g.globalAlpha = 1;

  drawSea(g, cam, t, true);

  // punti che salgono
  for (const q of fx.pops) {
    const k = q.t / 1.3;
    const x = cam.sx(q.x), y = cam.sy(q.y + k * 1.6);
    const size = Math.max(14, Math.min(44, S * (q.big ? 1.1 : 0.7))) * (k < 0.12 ? 0.6 + k * 3.3 : 1);
    g.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1;
    g.font = `${size}px "Lilita One", system-ui, sans-serif`;
    g.textAlign = "center";
    g.lineWidth = size * 0.2;
    g.strokeStyle = "#120b22";
    g.strokeText(q.text, x, y);
    g.fillStyle = q.big ? "#ffd23a" : "#ffffff";
    g.fillText(q.text, x, y);
    g.globalAlpha = 1;
  }

  // pioggia (spazio schermo, due strati)
  g.save();
  g.strokeStyle = "rgba(170,210,255,0.28)";
  g.lineWidth = 1;
  g.beginPath();
  const n = Math.min(fx.rainSeed.length, Math.round((W * H) / 3500));
  for (let i = 0; i < n; i++) {
    const [a, b, c] = fx.rainSeed[i];
    const sp = 900 + c * 700;
    const len = 10 + c * 18;
    const x = (a * (W + 200) + t * sp * 0.25) % (W + 200) - 100;
    const y = (b * (H + 100) + t * sp) % (H + 100) - 50;
    g.moveTo(x, y);
    g.lineTo(x - len * 0.25, y - len);
  }
  g.stroke();
  g.restore();

  // lampi
  if (fx.flash > 0 || fx.white > 0) {
    g.save();
    g.globalCompositeOperation = "lighter";
    const f = fx.flash > 0.45 ? fx.flash : fx.flash * (0.5 + 0.5 * Math.sin(t * 60));
    g.fillStyle = `rgba(140,190,255,${Math.min(0.35, f * 0.35)})`;
    g.fillRect(0, 0, W, H);
    if (fx.white > 0) {
      g.fillStyle = `rgba(255,220,170,${fx.white * 0.45})`;
      g.fillRect(0, 0, W, H);
    }
    g.restore();
  }
  // vignetta
  const vg = vignette(g, W, H);
  g.drawImage(vg, 0, 0, W, H);
}

let vgc: HTMLCanvasElement | null = null;
function vignette(_g: CanvasRenderingContext2D, W: number, H: number) {
  if (vgc && vgc.width === Math.round(W / 4) && vgc.height === Math.round(H / 4)) return vgc;
  vgc = document.createElement("canvas");
  vgc.width = Math.max(1, Math.round(W / 4));
  vgc.height = Math.max(1, Math.round(H / 4));
  const g = vgc.getContext("2d")!;
  const gr = g.createRadialGradient(vgc.width / 2, vgc.height * 0.45, Math.min(vgc.width, vgc.height) * 0.3, vgc.width / 2, vgc.height / 2, Math.max(vgc.width, vgc.height) * 0.75);
  gr.addColorStop(0, "rgba(0,0,0,0)");
  gr.addColorStop(1, "rgba(2,4,14,0.6)");
  g.fillStyle = gr;
  g.fillRect(0, 0, vgc.width, vgc.height);
  return vgc;
}
