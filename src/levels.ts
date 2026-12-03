// I livelli: due mondi da 10, l'ultimo di ogni mondo ha il kaiju boss.
// Unità: metri. La fionda è a x=0, il terreno a y=0, le fortezze tra x≈17 e x≈36.
export type Mat = "legno" | "vetro" | "pietra" | "bidone";
export type MechaKind = "recluta" | "sciame" | "saetta" | "ordigno" | "cargo" | "falce" | "titano";
export type BlockDef = { m: Mat; x: number; y: number; w: number; h: number; a?: number; s?: "box" | "tri" | "ball"; flip?: boolean };
export type KaijuDef = { x: number; y: number; size?: number; helm?: number; boss?: number };
export type GroundDef = { x0: number; x1: number; h: number };
export type LevelDef = {
  n: number; // 1..20
  world: number; // 0, 1
  name: string;
  mechas: MechaKind[];
  blocks: BlockDef[];
  kaiju: KaijuDef[];
  ground?: GroundDef[];
  sea?: number; // dove finisce la costa (oltre c'è il mare)
  stars: [number, number, number]; // soglie di punteggio (1 stella = vittoria)
  intro?: MechaKind; // mecha nuovo da presentare
};

export const WORLDS = [
  { name: "Il Porto", sub: "Mondo 1", sky: 0 },
  { name: "Le Scogliere", sub: "Mondo 2", sky: 1 },
];

const T = 0.3; // spessore di travi e pali
const KR = [0.48, 0.66, 0.9];

class B {
  blocks: BlockDef[] = [];
  kaiju: KaijuDef[] = [];
  ground: GroundDef[] = [];
  box(m: Mat, x: number, y0: number, w: number, h: number) {
    this.blocks.push({ m, x, y: y0 + h / 2, w, h });
    return y0 + h;
  }
  post(m: Mat, x: number, y0: number, h: number) {
    return this.box(m, x, y0, T, h);
  }
  beam(m: Mat, x: number, y0: number, w: number) {
    return this.box(m, x, y0, w, T);
  }
  // due pali e una trave: ritorna la quota del tetto
  frame(m: Mat, x: number, y0: number, w: number, h: number, roof: Mat = m) {
    this.post(m, x - w / 2 + T / 2, y0, h);
    this.post(m, x + w / 2 - T / 2, y0, h);
    return this.beam(roof, x, y0 + h, w);
  }
  // torre di piani uguali; k = taglie dei kaiju per piano (-1 = nessuno)
  tower(m: Mat | Mat[], x: number, y0: number, w: number, h: number, floors: number, k: number[] = [], helm: number[] = []) {
    let y = y0;
    for (let i = 0; i < floors; i++) {
      const mm = Array.isArray(m) ? m[i % m.length] : m;
      if ((k[i] ?? -1) >= 0) this.k(x, y, k[i], helm[i] ?? 0);
      y = this.frame(mm, x, y, w, h);
    }
    return y;
  }
  cube(m: Mat, x: number, y0: number, s = 0.6) {
    return this.box(m, x, y0, s, s);
  }
  wall(m: Mat, x: number, y0: number, n: number, s = 0.6) {
    let y = y0;
    for (let i = 0; i < n; i++) y = this.cube(m, x, y, s);
    return y;
  }
  barrel(x: number, y0: number) {
    return this.box("bidone", x, y0, 0.7, 0.9);
  }
  tri(m: Mat, x: number, y0: number, w: number, h: number, flip = false) {
    this.blocks.push({ m, x, y: y0 + h / 2, w, h, s: "tri", flip });
    return y0 + h;
  }
  ball(m: Mat, x: number, y0: number, d: number) {
    this.blocks.push({ m, x, y: y0 + d / 2, w: d, h: d, s: "ball" });
  }
  k(x: number, y0: number, size = 0, helm = 0) {
    this.kaiju.push({ x, y: y0 + KR[size] + 0.01, size, helm });
  }
  boss(x: number, y0: number, b: number, r: number) {
    this.kaiju.push({ x, y: y0 + r + 0.01, boss: b });
  }
  plat(x0: number, x1: number, h: number) {
    this.ground.push({ x0, x1, h });
    return h;
  }
}

type Make = (b: B) => void;
const defs: { name: string; mechas: MechaKind[]; make: Make; intro?: MechaKind; sea?: number }[] = [
  // ───────── Mondo 1: Il Porto ─────────
  {
    name: "Primo contatto",
    intro: "recluta",
    mechas: ["recluta", "recluta", "recluta"],
    make: (b) => {
      const y = b.frame("legno", 22, 0, 2.6, 2.0);
      b.k(22, 0, 0);
      b.k(22, y, 0);
    },
  },
  {
    name: "Doppia guardia",
    mechas: ["recluta", "recluta", "recluta"],
    make: (b) => {
      const y1 = b.frame("legno", 20.5, 0, 2.4, 2.0);
      b.k(20.5, 0, 0);
      const y2 = b.frame("legno", 25.5, 0, 2.4, 2.6, "vetro");
      b.k(25.5, 0, 1);
      b.k(25.5, y2, 0);
      b.box("vetro", 20.5, y1, 0.6, 0.6);
    },
  },
  {
    name: "Vetrate",
    intro: "sciame",
    mechas: ["sciame", "sciame", "recluta"],
    make: (b) => {
      b.tower("vetro", 23, 0, 2.6, 1.8, 3, [0, 0, 0]);
      b.tower(["vetro", "legno"], 27, 0, 2.2, 1.6, 2, [-1, 0]);
    },
  },
  {
    name: "La banchina",
    mechas: ["recluta", "sciame", "recluta"],
    make: (b) => {
      const h = b.plat(19, 31, 2.2);
      const y = b.frame("legno", 22, h, 2.6, 2.0, "vetro");
      b.k(22, h, 1);
      b.frame("legno", 26, h, 2.6, 2.0, "vetro");
      b.k(26, h, 0, 1);
      const y2 = b.beam("legno", 24, y, 6.6);
      b.frame("vetro", 24, y2, 2.6, 1.4);
      b.k(24, y2, 0);
    },
  },
  {
    name: "Torre di guardia",
    intro: "saetta",
    mechas: ["saetta", "saetta", "recluta"],
    make: (b) => {
      const y = b.tower("legno", 24, 0, 2.4, 2.0, 4, [0, -1, 1, -1]);
      b.k(24, y, 0, 1);
      b.frame("legno", 28, 0, 2.2, 1.6);
      b.k(28, 0, 0);
    },
  },
  {
    name: "Container",
    mechas: ["saetta", "sciame", "recluta", "saetta"],
    make: (b) => {
      b.frame("legno", 20, 0, 2.4, 2.4, "legno");
      b.k(20, 0, 0);
      b.frame("vetro", 23.4, 0, 3.6, 2.4, "legno");
      b.k(23.4, 0, 2);
      b.frame("legno", 26.8, 0, 2.4, 2.4, "legno");
      b.k(26.8, 0, 0, 1);
      const y = 2.4 + T;
      b.frame("vetro", 21.7, y, 3.0, 1.6, "legno");
      b.frame("vetro", 25.1, y, 3.0, 1.6, "legno");
      b.k(21.7, y, 0);
      b.k(25.1, y, 0);
    },
  },
  {
    name: "Bunker",
    intro: "ordigno",
    mechas: ["ordigno", "ordigno", "recluta"],
    make: (b) => {
      const y = b.frame("pietra", 22, 0, 3.0, 2.0);
      b.k(22, 0, 1, 1);
      b.wall("pietra", 21, y, 2);
      b.wall("pietra", 23, y, 2);
      b.beam("pietra", 22, y + 1.2, 2.6);
      b.k(22, y, 0);
      b.barrel(25, 0);
      b.frame("pietra", 27.5, 0, 2.6, 1.8);
      b.k(27.5, 0, 0, 2);
    },
  },
  {
    name: "Il ponte delle gru",
    mechas: ["recluta", "saetta", "ordigno", "sciame"],
    make: (b) => {
      b.tower("pietra", 20.5, 0, 1.8, 2.2, 2, [0, -1]);
      b.tower("legno", 29.5, 0, 1.8, 2.2, 2, [0, -1]);
      const y = 2 * (2.2 + T);
      b.beam("legno", 25, y, 11);
      b.k(23.5, y + T, 1);
      b.k(26.5, y + T, 0, 1);
      b.frame("vetro", 25, y + T, 1.8, 1.4);
      b.k(25, 0, 1);
      b.barrel(23, 0);
    },
  },
  {
    name: "Il muro",
    mechas: ["ordigno", "sciame", "saetta", "recluta"],
    make: (b) => {
      b.wall("pietra", 19.5, 0, 7);
      b.wall("pietra", 20.1, 0, 5);
      b.tower("vetro", 23.5, 0, 2.6, 1.8, 3, [1, 0, 0], [1, 0, 2]);
      b.tower("legno", 27.3, 0, 2.6, 1.8, 2, [0, 1], [0, 1]);
      b.barrel(25.5, 0);
    },
  },
  {
    name: "Granchiomante",
    mechas: ["recluta", "sciame", "saetta", "ordigno", "ordigno", "saetta"],
    make: (b) => {
      const h = b.plat(20, 34, 1.6);
      // trono di pietra con il boss
      b.post("pietra", 24.3, h, 4.0);
      b.post("pietra", 29.7, h, 4.0);
      b.boss(27, h, 1, 1.7);
      const y = b.beam("pietra", 27, h + 4.0, 6.0);
      b.frame("vetro", 25.5, y, 2.6, 1.6, "legno");
      b.frame("vetro", 28.5, y, 2.6, 1.6, "legno");
      b.k(25.5, y, 0);
      b.k(28.5, y, 0, 1);
      // avamposto davanti
      b.tower("legno", 21.6, h, 2.0, 1.8, 2, [0, 0], [1, 0]);
      b.barrel(30.45, h);
      b.frame("legno", 32.4, h, 2.6, 2.2);
      b.k(32.4, h, 0);
    },
  },
  // ───────── Mondo 2: Le Scogliere ─────────
  {
    name: "Approdo",
    intro: "cargo",
    mechas: ["cargo", "cargo", "recluta"],
    make: (b) => {
      // tetti larghi e bassi: dall'alto si sfondano
      b.frame("pietra", 21.5, 0, 3.4, 1.6, "legno");
      b.k(21.5, 0, 1);
      b.frame("pietra", 26, 0, 3.4, 1.6, "legno");
      b.k(26, 0, 1, 1);
      b.wall("pietra", 18.6, 0, 3);
    },
  },
  {
    name: "Il faro",
    mechas: ["cargo", "sciame", "saetta"],
    make: (b) => {
      const h = b.plat(22, 30, 2.6);
      const y = b.tower(["pietra", "vetro", "legno", "vetro"], 26, h, 2.0, 1.8, 4, [0, -1, 0, -1], [1, 0, 0, 0]);
      b.k(26, y, 1);
      b.frame("legno", 23.5, h, 2.0, 1.6);
      b.k(23.5, h, 0);
      b.k(19, 0, 0, 1);
      b.frame("vetro", 19, 0, 2.0, 1.6);
    },
  },
  {
    name: "Dietro le mura",
    intro: "falce",
    mechas: ["falce", "falce", "recluta"],
    make: (b) => {
      b.wall("pietra", 19, 0, 9);
      b.wall("pietra", 19.6, 0, 9);
      b.frame("legno", 23, 0, 2.4, 1.8);
      b.k(23, 0, 1);
      b.frame("legno", 26, 0, 2.4, 1.8, "legno");
      b.k(26, 0, 0, 1);
      b.k(26, 1.8 + T, 0);
    },
  },
  {
    name: "Raffineria",
    mechas: ["ordigno", "falce", "sciame", "saetta"],
    make: (b) => {
      b.barrel(20, 0);
      b.frame("legno", 22.5, 0, 2.6, 2.0, "pietra");
      b.k(22.5, 0, 1);
      b.barrel(25, 0);
      const y = b.frame("pietra", 27.5, 0, 2.6, 2.0, "legno");
      b.k(27.5, 0, 0, 2);
      b.barrel(27.5, y);
      b.frame("vetro", 30.2, 0, 2.0, 3.0);
      b.k(30.2, 0, 0);
      b.k(22.5, 2.0 + T, 0, 1);
    },
  },
  {
    name: "Scogli a gradoni",
    mechas: ["saetta", "cargo", "sciame", "falce"],
    make: (b) => {
      b.plat(20, 24, 1.2);
      b.plat(24, 28, 2.6);
      b.plat(28, 33, 4.0);
      b.frame("legno", 22, 1.2, 2.4, 1.8, "vetro");
      b.k(22, 1.2, 0);
      b.frame("vetro", 26, 2.6, 2.4, 1.8, "legno");
      b.k(26, 2.6, 1);
      const y = b.frame("pietra", 30.5, 4.0, 2.6, 2.0, "legno");
      b.k(30.5, 4.0, 1, 1);
      b.k(30.5, y, 0);
    },
  },
  {
    name: "Gabbia di cristallo",
    mechas: ["sciame", "sciame", "cargo", "saetta"],
    make: (b) => {
      b.tower("vetro", 22, 0, 2.4, 1.7, 3, [0, 0, 0], [1, 0, 1]);
      b.frame("vetro", 26.2, 0, 4.4, 3.4, "pietra");
      b.k(26.2, 0, 2, 1);
      const y = 3.4 + T;
      b.frame("vetro", 26.2, y, 2.4, 1.6);
      b.k(26.2, y, 0, 2);
      b.tower("vetro", 30.4, 0, 2.2, 1.7, 2, [0, 1]);
    },
  },
  {
    name: "Il Titano",
    intro: "titano",
    mechas: ["titano", "titano", "recluta"],
    make: (b) => {
      b.tower("pietra", 22.5, 0, 2.6, 2.0, 3, [1, 0, -1], [1, 2, 0]);
      b.tower("pietra", 27, 0, 2.6, 2.0, 2, [0, 1], [2, 1]);
      b.k(27, 2 * 2.3, 0, 1);
    },
  },
  {
    name: "La diga",
    mechas: ["titano", "ordigno", "falce", "sciame", "cargo"],
    make: (b) => {
      b.tri("pietra", 18.6, 0, 1.6, 2.2, true);
      b.wall("pietra", 19.7, 0, 6);
      b.wall("pietra", 20.3, 0, 6);
      b.beam("pietra", 22.2, 3.6, 4.4);
      b.post("pietra", 23.5, 0, 3.6);
      b.k(22, 0, 1, 1);
      b.k(25.5, 0, 1, 2);
      b.frame("legno", 25.5, 0, 2.4, 2.0, "vetro");
      b.tower("vetro", 29, 0, 2.4, 1.8, 2, [0, 0], [0, 1]);
      b.barrel(31.2, 0);
    },
  },
  {
    name: "Cittadella",
    mechas: ["sciame", "saetta", "ordigno", "cargo", "falce"],
    make: (b) => {
      const h = b.plat(21, 33, 1.8);
      b.tower(["legno", "vetro"], 22.5, h, 2.2, 1.8, 3, [0, 0, 1], [0, 1, 0]);
      b.tower(["pietra", "legno"], 27, h, 2.6, 2.0, 2, [1, 0], [2, 0]);
      const y = h + 2 * 2.3;
      b.frame("vetro", 27, y, 2.0, 1.4);
      b.k(27, y, 0, 1);
      b.tower("vetro", 31.4, h, 2.0, 1.8, 2, [0, 0], [1, 0]);
      b.barrel(29.2, h);
      b.ball("pietra", 22.5, h + 3 * (1.8 + T), 1.0);
    },
  },
  {
    name: "Re Fulmine",
    mechas: ["sciame", "saetta", "ordigno", "falce", "cargo", "titano", "ordigno"],
    make: (b) => {
      const h = b.plat(19, 36, 1.4);
      b.wall("pietra", 20, h, 4);
      b.post("pietra", 24.2, h, 4.6);
      b.post("pietra", 30.2, h, 4.6);
      b.boss(27.2, h, 2, 1.9);
      const y = b.beam("pietra", 27.2, h + 4.6, 6.6);
      b.tower(["vetro", "legno"], 25.6, y, 2.6, 1.6, 2, [0, 0], [2, 0]);
      b.tower(["legno", "vetro"], 28.8, y, 2.6, 1.6, 2, [0, 1], [1, 0]);
      b.frame("legno", 22.2, h, 2.4, 2.0, "vetro");
      b.k(22.2, h, 0, 1);
      b.barrel(32, h);
      b.tower("pietra", 34, h, 2.2, 2.0, 2, [1, 0], [1, 2]);
    },
  },
];

import STARS from "./stars.json";

export const LEVELS: LevelDef[] = defs.map((d, i) => {
  const b = new B();
  d.make(b);
  const st = (STARS as unknown as Record<string, [number, number, number]>)[String(i + 1)];
  return {
    n: i + 1,
    world: i < 10 ? 0 : 1,
    name: d.name,
    mechas: d.mechas,
    blocks: b.blocks,
    kaiju: b.kaiju,
    ground: b.ground,
    // la costa finisce poco dopo la fortezza: chi viene sbalzato oltre cade in mare
    sea: d.sea ?? Math.ceil(Math.max(...b.blocks.map((k) => k.x + k.w / 2), ...b.kaiju.map((k) => k.x + 1), ...b.ground.map((g) => g.x1)) + 6),
    intro: d.intro,
    stars: st ?? [1, 40000, 60000],
  };
});
