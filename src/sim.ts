// Simulazione pura (niente DOM): fisica planck a passo fisso 1/60, danni, punteggio, turni.
// Deterministica: nessun Math.random qui dentro, così il bot può provare i tiri in anticipo
// ricostruendo il mondo da una fotografia (`snapshot`).
import { World, Vec2, Box, Circle, Polygon, Edge, type Body } from "planck";
import type { LevelDef, Mat, MechaKind, BlockDef, KaijuDef } from "./levels";

export const DT = 1 / 60;
export const G = 10;
export const VMAX = 23; // m/s a fionda tirata al massimo
export const LAUNCH = { x: 0, y: 3.4 }; // dove parte il mecha
export const PULL = 2.4; // m di elastico al massimo
export const WORLD_X = [-40, 160] as const;

export type MechaSpec = {
  name: string;
  r: number;
  density: number;
  ability: string; // nome dell'abilità (HUD)
  desc: string; // una riga per la scheda
  vs: Record<"legno" | "vetro" | "pietra", number>; // moltiplicatore di danno sui materiali
  color: string;
  glow: string;
};

export const MECHA: Record<MechaKind, MechaSpec> = {
  recluta: { name: "Recluta", r: 0.5, density: 5, ability: "Pugno", desc: "Tocca in volo: pugno a razzo che spinge avanti tutto quello che ha davanti.", vs: { legno: 1, vetro: 1, pietra: 0.8 }, color: "#ff5a36", glow: "#7ff3ff" },
  sciame: { name: "Sciame", r: 0.36, density: 5, ability: "Tre droni", desc: "Tocca in volo: si divide in tre droni. Il vetro va in frantumi.", vs: { legno: 0.55, vetro: 3.2, pietra: 0.35 }, color: "#3aa0ff", glow: "#bff6ff" },
  saetta: { name: "Saetta", r: 0.44, density: 5, ability: "Scatto", desc: "Tocca in volo: scatto a tutto razzo dritto avanti. Spacca il legno.", vs: { legno: 2.4, vetro: 1, pietra: 0.45 }, color: "#ffd23a", glow: "#fff4b0" },
  ordigno: { name: "Ordigno", r: 0.58, density: 5, ability: "Boom", desc: "Tocca quando vuoi: esplode. Se non lo tocchi, esplode da solo dopo l'urto.", vs: { legno: 1, vetro: 1, pietra: 1 }, color: "#2b2d3a", glow: "#ff8a1f" },
  cargo: { name: "Cargo", r: 0.58, density: 4, ability: "Sgancio", desc: "Tocca in volo: sgancia una mina che cade dritta, e lui schizza via in alto.", vs: { legno: 0.8, vetro: 0.8, pietra: 0.8 }, color: "#eef3f6", glow: "#3ff0c8" },
  falce: { name: "Falce", r: 0.46, density: 5, ability: "Ritorno", desc: "Tocca in volo: torna indietro come un boomerang e colpisce da dietro.", vs: { legno: 1.7, vetro: 1.2, pietra: 0.6 }, color: "#5be36a", glow: "#e2ff7a" },
  titano: { name: "Titano", r: 0.9, density: 6, ability: "Schianto", desc: "Pesantissimo. Tocca in volo: piomba giù con tutto il peso.", vs: { legno: 1.5, vetro: 1.5, pietra: 1.4 }, color: "#8a8f9c", glow: "#ff3d6e" },
};

export const MAT: Record<Mat, { density: number; friction: number; restitution: number; hp: number; pts: number }> = {
  legno: { density: 1.1, friction: 0.7, restitution: 0.05, hp: 26, pts: 500 },
  vetro: { density: 0.9, friction: 0.35, restitution: 0.05, hp: 8, pts: 500 },
  pietra: { density: 2.6, friction: 0.85, restitution: 0.02, hp: 110, pts: 700 },
  bidone: { density: 1.2, friction: 0.6, restitution: 0.1, hp: 6, pts: 1000 },
};

export const KAIJU_R = [0.48, 0.66, 0.9];
const KAIJU_HP = [7, 12, 20];
const HELM_HP = [0, 10, 22];
export const BOSS = [
  { name: "", r: 0, hp: 0 },
  { name: "Granchiomante", r: 1.7, hp: 170 },
  { name: "Re Fulmine", r: 1.9, hp: 230 },
];

export type Kind = "block" | "kaiju" | "mecha" | "mine" | "ground";
export type Ent = {
  id: number;
  kind: Kind;
  body: Body;
  hp: number;
  maxHp: number;
  dead: boolean;
  // forma per il disegno
  shape: "box" | "tri" | "ball";
  w: number;
  h: number;
  r: number;
  mat?: Mat;
  size?: number;
  helm?: number;
  boss?: number;
  mk?: MechaKind;
  used?: boolean; // abilità usata
  impactStep?: number; // primo urto
  bornStep: number;
  lastHurt: number; // passo dell'ultimo danno (faccine)
  prev: { x: number; y: number; a: number };
  vertices?: { x: number; y: number }[]; // triangoli
};

export type Ev =
  | { t: "hit"; x: number; y: number; mat: Mat | "kaiju" | "mecha" | "ground"; p: number }
  | { t: "break"; x: number; y: number; w: number; h: number; a: number; mat: Mat; vx: number; vy: number }
  | { t: "kaiju"; x: number; y: number; r: number; boss: number; last: boolean }
  | { t: "boom"; x: number; y: number; r: number }
  | { t: "launch"; mk: MechaKind }
  | { t: "ability"; mk: MechaKind; x: number; y: number }
  | { t: "score"; x: number; y: number; pts: number; big?: boolean }
  | { t: "splash"; x: number; y: number; p: number };

export type Shot = { angle: number; power: number; ability: number }; // ability = passi dal lancio, -1 mai

export type Phase = "aim" | "fly" | "win" | "lose";

type BodyState = { k: Kind; x: number; y: number; a: number; vx: number; vy: number; w: number; hp: number; e: Partial<Ent> };
export type Snapshot = { step: number; score: number; queue: number; bodies: BodyState[]; flown: number[] };

export class Sim {
  world: World;
  ents: Ent[] = [];
  level: LevelDef;
  step = 0;
  phase: Phase = "aim";
  score = 0;
  queue = 0; // indice del prossimo mecha in level.mechas
  current: Ent | null = null; // mecha in volo (ultimo lanciato)
  flyStep = 0;
  quiet = 0;
  armed = false; // niente danni prima del primo lancio (assestamento)
  events: Ev[] = [];
  private nextId = 1;
  private pending: { e: Ent; d: number }[] = [];
  private booms: { x: number; y: number; r: number; f: number; d: number }[] = [];
  winStep = -1;

  constructor(level: LevelDef, snap?: Snapshot) {
    this.level = level;
    this.world = new World({ gravity: Vec2(0, -G) });
    this.world.on("post-solve", (c, imp) => {
      let s = 0;
      for (const v of imp.normalImpulses) s += v;
      if (s < 0.25) return;
      const a = c.getFixtureA().getBody().getUserData() as Ent;
      const b = c.getFixtureB().getBody().getUserData() as Ent;
      if (!a || !b) return;
      this.hurtBy(a, b, s, c);
      this.hurtBy(b, a, s, c);
    });
    // terreno: costa a quota 0, oltre WORLD_X il mare
    const g = this.world.createBody({ type: "static" });
    g.createFixture(Edge(Vec2(WORLD_X[0], 0), Vec2(level.sea ?? 120, 0)), { friction: 0.9 });
    g.setUserData(this.mk("ground", g, 0, "box", 0, 0, 0));
    for (const p of level.ground ?? []) {
      const b = this.world.createBody({ type: "static", position: Vec2((p.x0 + p.x1) / 2, p.h / 2) });
      b.createFixture(Box((p.x1 - p.x0) / 2, p.h / 2), { friction: 0.9 });
      b.setUserData(this.mk("ground", b, 0, "box", p.x1 - p.x0, p.h, 0));
    }
    if (snap) this.restore(snap);
    else {
      for (const d of level.blocks) this.addBlock(d);
      for (const d of level.kaiju) this.addKaiju(d);
      // assestamento: 1,5 s senza danni, così il livello parte fermo
      for (let i = 0; i < 90; i++) this.world.step(DT, 8, 3);
      for (const e of this.ents) this.keepPrev(e);
    }
  }

  private mk(kind: Kind, body: Body, hp: number, shape: Ent["shape"], w: number, h: number, r: number): Ent {
    const e: Ent = { id: this.nextId++, kind, body, hp, maxHp: hp, dead: false, shape, w, h, r, bornStep: this.step, lastHurt: -999, prev: { x: 0, y: 0, a: 0 } };
    if (kind !== "ground") this.ents.push(e);
    return e;
  }
  private keepPrev(e: Ent) {
    const p = e.body.getPosition();
    e.prev.x = p.x;
    e.prev.y = p.y;
    e.prev.a = e.body.getAngle();
  }

  addBlock(d: BlockDef, st?: BodyState) {
    const m = MAT[d.m];
    const b = this.world.createBody({ type: "dynamic", position: Vec2(st?.x ?? d.x, st?.y ?? d.y), angle: st?.a ?? d.a ?? 0, angularDamping: d.s === "ball" ? 1.5 : 0.1 });
    const s = d.s ?? "box";
    let e: Ent;
    if (s === "ball") {
      b.createFixture(Circle(d.w / 2), { density: m.density, friction: m.friction, restitution: m.restitution });
      e = this.mk("block", b, m.hp * (d.w * d.w) * 0.9, "ball", d.w, d.w, d.w / 2);
    } else if (s === "tri") {
      // triangolo rettangolo: angolo retto in basso a sinistra se w>0, a destra se flip
      const hw = d.w / 2, hh = d.h / 2;
      const v = d.flip ? [Vec2(-hw, -hh), Vec2(hw, -hh), Vec2(hw, hh)] : [Vec2(-hw, -hh), Vec2(hw, -hh), Vec2(-hw, hh)];
      b.createFixture(Polygon(v), { density: m.density, friction: m.friction, restitution: m.restitution });
      e = this.mk("block", b, m.hp * Math.max(0.6, (d.w * d.h) / 0.7), "tri", d.w, d.h, 0);
      e.vertices = v.map((p) => ({ x: p.x, y: p.y }));
    } else {
      b.createFixture(Box(d.w / 2, d.h / 2), { density: m.density, friction: m.friction, restitution: m.restitution });
      // pezzi grandi reggono di più (un blocco 2,4x0,3 ~ 1)
      const k = d.m === "bidone" ? 1 : Math.max(0.55, Math.min(2.4, (d.w * d.h) / 0.72));
      e = this.mk("block", b, m.hp * k, "box", d.w, d.h, 0);
    }
    e.mat = d.m;
    if (st) {
      b.setLinearVelocity(Vec2(st.vx, st.vy));
      b.setAngularVelocity(st.w);
      e.hp = st.hp;
      Object.assign(e, st.e);
    }
    b.setUserData(e);
    this.keepPrev(e);
    return e;
  }

  addKaiju(d: KaijuDef, st?: BodyState) {
    const boss = d.boss ?? 0;
    const r = boss ? BOSS[boss].r : KAIJU_R[d.size ?? 0];
    const b = this.world.createBody({ type: "dynamic", position: Vec2(st?.x ?? d.x, st?.y ?? d.y), angle: st?.a ?? 0, angularDamping: 2 });
    b.createFixture(Circle(r), { density: boss ? 1.6 : 1, friction: 0.8, restitution: 0.15 });
    const hp = boss ? BOSS[boss].hp : KAIJU_HP[d.size ?? 0] + HELM_HP[d.helm ?? 0];
    const e = this.mk("kaiju", b, hp, "ball", r * 2, r * 2, r);
    e.size = d.size ?? 0;
    e.helm = d.helm ?? 0;
    e.boss = boss;
    if (st) {
      b.setLinearVelocity(Vec2(st.vx, st.vy));
      b.setAngularVelocity(st.w);
      e.hp = st.hp;
      Object.assign(e, st.e);
    }
    b.setUserData(e);
    this.keepPrev(e);
    return e;
  }

  addMecha(mk: MechaKind, x: number, y: number, vx: number, vy: number, rScale = 1) {
    const s = MECHA[mk];
    const r = s.r * rScale;
    const b = this.world.createBody({ type: "dynamic", position: Vec2(x, y), bullet: true, angularDamping: 0.4 });
    b.createFixture(Circle(r), { density: s.density, friction: 0.6, restitution: 0.25 });
    b.setLinearVelocity(Vec2(vx, vy));
    const e = this.mk("mecha", b, 1, "ball", r * 2, r * 2, r);
    e.mk = mk;
    b.setUserData(e);
    this.keepPrev(e);
    return e;
  }

  // ---------- danni ----------
  private hurtBy(t: Ent, o: Ent, imp: number, c: { getWorldManifold: (m: null) => { points: { x: number; y: number }[] } | undefined }) {
    if (t.dead || (t.kind !== "block" && t.kind !== "kaiju")) {
      if (t.kind === "mecha" && t.impactStep === undefined && o.kind !== "mecha") {
        t.impactStep = this.step;
        this.noteHit(c, "mecha", imp);
      }
      if (t.kind === "mine" && !t.dead) {
        t.dead = true;
        const p = t.body.getPosition();
        this.booms.push({ x: p.x, y: p.y, r: 3.6, f: 70, d: 22 });
      }
      return;
    }
    if (!this.armed) return;
    let thr = t.kind === "kaiju" ? 0.5 : 0.8;
    let mult = 1;
    if (o.kind === "mecha" && o.mk) {
      if (t.kind === "block" && t.mat && t.mat !== "bidone") mult = MECHA[o.mk].vs[t.mat];
      if (o.mk === "saetta" && o.used && t.mat === "legno") mult *= 1.4;
      if (o.mk === "titano" && o.used) mult *= 1.6;
    }
    if (o.kind === "ground") thr *= 1.6;
    // il boss è corazzato: le macerie lo scalfiscono appena, servono colpi diretti ed esplosioni
    if (t.boss && o.kind !== "mecha" && o.kind !== "mine") mult *= 0.25;
    const dmg = Math.max(0, imp - thr) * mult * 0.55;
    if (dmg <= 0.05) return;
    this.pending.push({ e: t, d: dmg });
    if (imp > 2.5) this.noteHit(c, t.kind === "kaiju" ? "kaiju" : t.mat!, imp);
  }

  private noteHit(c: { getWorldManifold: (m: null) => { points: { x: number; y: number }[] } | undefined }, mat: Mat | "kaiju" | "mecha" | "ground", p: number) {
    const wm = c.getWorldManifold(null);
    const pt = wm?.points[0];
    if (pt) this.events.push({ t: "hit", x: pt.x, y: pt.y, mat, p });
  }

  private damage(e: Ent, d: number) {
    if (e.dead) return;
    e.hp -= d;
    e.lastHurt = this.step;
    // punti per il danno, a scatti di 10
    const pts = Math.round(Math.min(d, e.maxHp) * 12) * 10;
    if (pts > 0 && e.kind === "block") this.score += Math.min(pts, 300);
    if (e.hp <= 0) this.kill(e);
  }

  private kill(e: Ent, silent = false) {
    if (e.dead) return;
    e.dead = true;
    const p = e.body.getPosition();
    const v = e.body.getLinearVelocity();
    if (e.kind === "block") {
      const pts = MAT[e.mat!].pts;
      if (!silent) {
        this.score += pts;
        this.events.push({ t: "break", x: p.x, y: p.y, w: e.w, h: e.h, a: e.body.getAngle(), mat: e.mat!, vx: v.x, vy: v.y });
        this.events.push({ t: "score", x: p.x, y: p.y, pts });
      }
      if (e.mat === "bidone") this.booms.push({ x: p.x, y: p.y, r: 4.2, f: 85, d: 26 });
    } else if (e.kind === "kaiju") {
      const pts = e.boss ? 15000 : 5000;
      this.score += pts;
      const last = this.kaijuAlive() === 0;
      this.events.push({ t: "kaiju", x: p.x, y: p.y, r: e.r, boss: e.boss ?? 0, last });
      this.events.push({ t: "score", x: p.x, y: p.y + e.r, pts, big: true });
      if (silent && p.y < 0) this.events.push({ t: "splash", x: p.x, y: 0, p: e.r });
    } else if (e.kind === "mecha" || e.kind === "mine") {
      if (silent && p.y < 0.5) this.events.push({ t: "splash", x: p.x, y: 0, p: e.r });
    }
  }

  kaijuAlive() {
    let n = 0;
    for (const e of this.ents) if (e.kind === "kaiju" && !e.dead) n++;
    return n;
  }
  bossAlive() {
    return this.ents.find((e) => e.kind === "kaiju" && e.boss && !e.dead) ?? null;
  }

  private explode(x: number, y: number, r: number, f: number, d: number) {
    this.events.push({ t: "boom", x, y, r });
    const was = this.armed;
    this.armed = true;
    for (const e of this.ents) {
      if (e.dead || e.kind === "mine") continue;
      const p = e.body.getPosition();
      const dx = p.x - x, dy = p.y - y;
      const dist = Math.hypot(dx, dy) - e.r * 0.5;
      if (dist > r) continue;
      const k = 1 - Math.max(0, dist) / r;
      const n = Math.hypot(dx, dy) || 1;
      const m = e.body.getMass();
      // spinta proporzionale alla massa, con un tetto per i pezzi leggeri
      const imp = f * k * Math.min(1, 0.35 + m * 0.25);
      e.body.applyLinearImpulse(Vec2((dx / n) * imp, (dy / n) * imp + imp * 0.25), p, true);
      if (e.kind === "block" || e.kind === "kaiju") {
        let mult = 1;
        if (e.mat === "pietra") mult = 0.85;
        if (e.kind === "kaiju" && e.boss) mult = 0.7;
        this.damage(e, d * k * mult * (e.kind === "kaiju" ? 0.6 : 1));
      }
    }
    this.armed = was || true;
  }

  // ---------- turni ----------
  get nextMecha(): MechaKind | null {
    return this.level.mechas[this.queue] ?? null;
  }

  launch(angle: number, power: number) {
    if (this.phase !== "aim") return;
    const mk = this.nextMecha;
    if (!mk) return;
    power = Math.max(0.05, Math.min(1, power));
    const v = VMAX * power;
    this.queue++;
    this.armed = true;
    this.current = this.addMecha(mk, LAUNCH.x, LAUNCH.y, Math.cos(angle) * v, Math.sin(angle) * v);
    this.phase = "fly";
    this.flyStep = 0;
    this.quiet = 0;
    this.events.push({ t: "launch", mk });
  }

  canAbility() {
    const c = this.current;
    if (!c || c.dead || c.used || this.phase !== "fly" || !c.mk) return false;
    if (c.mk === "ordigno") return true;
    return c.impactStep === undefined;
  }

  ability() {
    if (!this.canAbility()) return false;
    const c = this.current!;
    c.used = true;
    const p = c.body.getPosition();
    const v = c.body.getLinearVelocity();
    const sp = Math.hypot(v.x, v.y) || 1;
    this.events.push({ t: "ability", mk: c.mk!, x: p.x, y: p.y });
    switch (c.mk) {
      case "recluta": {
        // pugno a razzo: spinta in avanti al mecha e onda d'urto davanti
        c.body.setLinearVelocity(Vec2(v.x * 1.35 + 3, v.y * 0.6));
        for (const e of this.ents) {
          if (e.dead || e === c || e.kind === "mecha") continue;
          const q = e.body.getPosition();
          const dx = q.x - p.x, dy = q.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d > 4.5 || dx < -0.5) continue;
          const k = 1 - d / 4.5;
          e.body.applyLinearImpulse(Vec2(18 * k * Math.min(1, e.body.getMass() * 0.4 + 0.3), 3 * k), q, true);
        }
        break;
      }
      case "sciame": {
        const ang = Math.atan2(v.y, v.x);
        for (const da of [-0.2, 0.2]) {
          const a = ang + da;
          const m = this.addMecha("sciame", p.x, p.y + da * 1.6, Math.cos(a) * sp, Math.sin(a) * sp, 0.85);
          m.used = true;
        }
        break;
      }
      case "saetta": {
        const k = Math.max(sp, 10) * 2.1;
        c.body.setLinearVelocity(Vec2((v.x / sp) * k, (v.y / sp) * k));
        break;
      }
      case "ordigno":
        c.dead = true;
        this.booms.push({ x: p.x, y: p.y, r: 4.6, f: 95, d: 30 });
        break;
      case "cargo": {
        const b = this.world.createBody({ type: "dynamic", position: Vec2(p.x, p.y - c.r - 0.45), bullet: true });
        b.createFixture(Box(0.32, 0.32), { density: 8, friction: 0.5 });
        b.setLinearVelocity(Vec2(0, Math.min(v.y, 0) - 16));
        const m = this.mk("mine", b, 1, "box", 0.64, 0.64, 0.32);
        b.setUserData(m);
        this.keepPrev(m);
        c.body.setLinearVelocity(Vec2(v.x * 1.2 + 4, 15));
        break;
      }
      case "falce":
        c.body.setLinearVelocity(Vec2(-Math.abs(v.x) * 1.1 - 8, Math.max(v.y, -2) + 2));
        break;
      case "titano":
        c.body.setLinearVelocity(Vec2(v.x * 0.35, -26));
        break;
    }
    return true;
  }

  // Un passo di 1/60 s.
  tick() {
    for (const e of this.ents) this.keepPrev(e);
    this.world.step(DT, 8, 3);
    this.step++;
    // danni accumulati dal passo
    const pend = this.pending;
    this.pending = [];
    for (const p of pend) this.damage(p.e, p.d);
    // l'ordigno esplode da solo 1,6 s dopo il primo urto
    for (const e of this.ents)
      if (e.kind === "mecha" && e.mk === "ordigno" && !e.used && !e.dead && e.impactStep !== undefined && this.step - e.impactStep > 96) {
        e.used = true;
        e.dead = true;
        const q = e.body.getPosition();
        this.events.push({ t: "ability", mk: "ordigno", x: q.x, y: q.y });
        this.booms.push({ x: q.x, y: q.y, r: 4.6, f: 95, d: 30 });
      }
    while (this.booms.length) {
      const b = this.booms.shift()!;
      this.explode(b.x, b.y, b.r, b.f, b.d);
      const more = this.pending;
      this.pending = [];
      for (const p of more) this.damage(p.e, p.d);
    }
    // fuori dal mondo o in mare
    const sea = this.level.sea ?? 120;
    for (const e of this.ents) {
      if (e.dead) continue;
      const p = e.body.getPosition();
      if (p.y < -3 || p.x > sea + 30 || p.x < -8 || (p.x > sea + 1 && p.y < -0.5)) this.kill(e, true);
    }
    // i mecha atterrati spariscono dopo un po'
    for (const e of this.ents)
      if (e.kind === "mecha" && !e.dead && e !== this.current && e.impactStep !== undefined && this.step - e.impactStep > 300) e.dead = true;
    // via i corpi morti
    if (this.ents.some((e) => e.dead)) {
      for (const e of this.ents) if (e.dead) this.world.destroyBody(e.body);
      this.ents = this.ents.filter((e) => !e.dead);
    }
    if (this.phase === "fly") {
      this.flyStep++;
      let moving = false;
      for (const e of this.ents) {
        if (!e.body.isAwake()) continue;
        const v = e.body.getLinearVelocity();
        if (v.x * v.x + v.y * v.y > 0.09 || Math.abs(e.body.getAngularVelocity()) > 0.3) {
          moving = true;
          break;
        }
      }
      const cur = this.current;
      const flying = cur && !cur.dead && cur.impactStep === undefined && this.flyStep < 600;
      this.quiet = moving || flying || this.booms.length ? 0 : this.quiet + 1;
      const alive = this.kaijuAlive();
      if ((this.quiet > 30 && this.flyStep > 40) || this.flyStep > 60 * 11 || (alive === 0 && this.flyStep > 40 && (this.quiet > 10 || this.winStep >= 0 && this.step - this.winStep > 150))) {
        this.endTurn();
      } else if (alive === 0 && this.winStep < 0) this.winStep = this.step;
    }
  }

  private endTurn() {
    for (const e of this.ents) if (e.kind === "mecha" || e.kind === "mine") e.dead = true;
    for (const e of this.ents) if (e.dead) this.world.destroyBody(e.body);
    this.ents = this.ents.filter((e) => !e.dead);
    this.current = null;
    if (this.kaijuAlive() === 0) {
      const left = this.level.mechas.length - this.queue;
      this.score += left * 10000;
      this.phase = "win";
    } else if (this.queue >= this.level.mechas.length) this.phase = "lose";
    else this.phase = "aim";
  }

  // ---------- fotografia per il bot ----------
  snapshot(): Snapshot {
    const bodies: BodyState[] = [];
    for (const e of this.ents) {
      if (e.dead || e.kind === "mecha" || e.kind === "mine") continue;
      const p = e.body.getPosition();
      const v = e.body.getLinearVelocity();
      bodies.push({
        k: e.kind,
        x: p.x,
        y: p.y,
        a: e.body.getAngle(),
        vx: v.x,
        vy: v.y,
        w: e.body.getAngularVelocity(),
        hp: e.hp,
        e: { maxHp: e.maxHp, mat: e.mat, size: e.size, helm: e.helm, boss: e.boss, w: e.w, h: e.h, shape: e.shape, vertices: e.vertices, r: e.r },
      });
    }
    return { step: this.step, score: this.score, queue: this.queue, bodies, flown: [] };
  }

  private restore(s: Snapshot) {
    this.step = s.step;
    this.score = s.score;
    this.queue = s.queue;
    for (const b of s.bodies) {
      if (b.k === "block") {
        const flip = b.e.vertices ? b.e.vertices[2].x > 0 : false;
        this.addBlock({ m: b.e.mat!, x: b.x, y: b.y, w: b.e.w!, h: b.e.h!, s: b.e.shape, flip }, b);
      } else if (b.k === "kaiju") this.addKaiju({ x: b.x, y: b.y, size: b.e.size, helm: b.e.helm, boss: b.e.boss }, b);
    }
  }

  // Gioca un tiro fino alla fine del turno (per il bot e i test).
  playShot(s: Shot, maxSteps = 60 * 12) {
    this.launch(s.angle, s.power);
    let n = 0;
    while (this.phase === "fly" && n < maxSteps) {
      if (s.ability >= 0 && this.flyStep === s.ability) this.ability();
      this.tick();
      n++;
    }
    this.events.length = 0;
  }
}

// Posizione del mecha a t secondi dal lancio (senza urti): per la traiettoria e il bot.
export function ballistic(angle: number, power: number, t: number) {
  const v = VMAX * power;
  return { x: LAUNCH.x + Math.cos(angle) * v * t, y: LAUNCH.y + Math.sin(angle) * v * t - 0.5 * G * t * t };
}
