// Il bot: prova i tiri in un mondo copiato dalla fotografia attuale e sceglie il migliore.
// È un generatore: ogni prova è un `yield`, così nel browser si spalma su più fotogrammi.
import { Sim, ballistic, VMAX, LAUNCH, type Shot } from "./sim";
import type { LevelDef, MechaKind } from "./levels";

const DEG = Math.PI / 180;

function stepAt(angle: number, power: number, x: number): number {
  const vx = Math.cos(angle) * VMAX * power;
  if (vx <= 0.5) return -1;
  const t = (x - LAUNCH.x) / vx;
  if (t <= 0.05 || ballistic(angle, power, t).y < 0.3) return -1;
  return Math.round(t * 60);
}

export type Rated = { shot: Shot; kills: number; score: number; win: boolean; value: number };

function rate(level: LevelDef, snap: ReturnType<Sim["snapshot"]>, shot: Shot, aliveBefore: number, bossHp: number): Rated {
  const s = new Sim(level, snap);
  s.playShot(shot);
  const alive = s.kaijuAlive();
  const kills = aliveBefore - alive;
  const boss = s.bossAlive();
  const bossDmg = boss ? bossHp - boss.hp : bossHp; // danno al boss conta tanto
  const win = alive === 0;
  const value = (win ? 1e7 : 0) + kills * 1e5 + bossDmg * 4000 + (s.score - snap.score);
  return { shot, kills, score: s.score, win, value };
}

function abilitySteps(mk: MechaKind, angle: number, power: number, xs: number[], front: number): number[] {
  const out = new Set<number>();
  const at = (x: number) => {
    const s = stepAt(angle, power, x);
    if (s > 3) out.add(s);
  };
  switch (mk) {
    case "recluta":
      at(front - 2.5);
      for (const x of xs) at(x - 3);
      break;
    case "sciame":
      at(front - 4);
      at(front - 1.5);
      break;
    case "saetta":
      at(front - 10);
      at(front - 5);
      at(front - 2);
      break;
    case "ordigno":
    case "cargo":
    case "titano":
      for (const x of xs) at(x);
      break;
    case "falce":
      for (const x of xs) at(x + 2.5), at(x + 5);
      break;
  }
  return [...out];
}

export function* plan(sim: Sim, opts: { budget?: number; hint?: Shot } = {}): Generator<void, Shot> {
  const level = sim.level;
  const mk = sim.nextMecha!;
  const snap = sim.snapshot();
  const aliveBefore = sim.kaijuAlive();
  const boss = sim.bossAlive();
  const bossHp = boss ? boss.hp : 0;
  const kx = sim.ents.filter((e) => e.kind === "kaiju").map((e) => e.body.getPosition().x);
  const bx = sim.ents.filter((e) => e.kind === "block").map((e) => e.body.getPosition().x);
  const front = Math.min(...kx, ...bx);
  let best: Rated | null = null;
  const consider = (r: Rated) => {
    if (!best || r.value > best.value) best = r;
  };
  if (opts.hint) {
    consider(rate(level, snap, opts.hint, aliveBefore, bossHp));
    yield;
    if (best!.win) return best!.shot;
  }
  // 1) passata grossa senza abilità (l'ordigno esplode comunque da solo)
  const coarse: Rated[] = [];
  const powers = [1, 0.88, 0.76, 0.64];
  for (let a = -6; a <= 74; a += 4)
    for (const p of powers) {
      const r = rate(level, snap, { angle: a * DEG, power: p, ability: -1 }, aliveBefore, bossHp);
      coarse.push(r);
      consider(r);
      yield;
      if (best!.win && best!.shot.ability < 0 && opts.budget) return best!.shot;
    }
  coarse.sort((a, b) => b.value - a.value);
  // 2) attorno ai migliori: angolo fine e abilità
  const top = coarse.slice(0, opts.budget ? 5 : 8);
  for (const c of top) {
    for (const da of [-2, -1, 0, 1, 2]) {
      const angle = c.shot.angle + da * DEG;
      const steps = da === 0 ? abilitySteps(mk, angle, c.shot.power, kx, front) : [];
      if (da !== 0) {
        consider(rate(level, snap, { angle, power: c.shot.power, ability: -1 }, aliveBefore, bossHp));
        yield;
      }
      for (const st of steps) {
        consider(rate(level, snap, { angle, power: c.shot.power, ability: st }, aliveBefore, bossHp));
        yield;
      }
    }
  }
  // 3) abilità su tutta la griglia per chi ne ha bisogno (falce, cargo, titano: il tiro senza non dice niente)
  if (mk === "falce" || mk === "cargo" || mk === "titano") {
    for (let a = 0; a <= 72; a += 6)
      for (const p of [1, 0.85, 0.7]) {
        for (const st of abilitySteps(mk, a * DEG, p, kx, front)) {
          consider(rate(level, snap, { angle: a * DEG, power: p, ability: st }, aliveBefore, bossHp));
          yield;
        }
      }
  }
  return best!.shot;
}

export function planNow(sim: Sim, opts: { budget?: number; hint?: Shot } = {}): Shot {
  const g = plan(sim, opts);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
