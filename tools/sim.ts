// Il bot gioca ogni livello senza grafica: dice se è risolvibile, con quanti mecha e che punteggio.
// Uso: bun tools/sim.ts [livello...] [--stars]   (--stars riscrive src/stars.json dalle prove)
import { LEVELS } from "../src/levels";
import { Sim } from "../src/sim";
import { planNow } from "../src/bot";

const args = process.argv.slice(2);
const writeStars = args.includes("--stars");
const only = args.filter((a) => /^\d+$/.test(a)).map(Number);
const stars: Record<string, [number, number, number]> = await Bun.file("src/stars.json").json();
const sols: Record<string, { angle: number; power: number; ability: number }[]> = await Bun.file("src/solutions.json").json().catch(() => ({}));
let ok = 0;
for (const L of LEVELS) {
  if (only.length && !only.includes(L.n)) continue;
  const t0 = performance.now();
  const sim = new Sim(L);
  const shots = [];
  const start = sim.kaijuAlive();
  while (sim.phase === "aim") {
    const shot = planNow(sim);
    shots.push(shot);
    sim.playShot(shot);
  }
  const win = sim.phase === "win";
  if (win) ok++;
  const used = L.mechas.length - (L.mechas.length - sim.queue);
  const ms = Math.round(performance.now() - t0);
  console.log(
    `${String(L.n).padStart(2)} ${L.name.padEnd(22)} ${win ? "VINTO" : "perso"} mecha ${used}/${L.mechas.length} kaiju ${start - sim.kaijuAlive()}/${start} punti ${sim.score} (${ms} ms)`,
  );
  if (win) {
    sols[L.n] = shots.map((s) => ({ angle: +s.angle.toFixed(4), power: +s.power.toFixed(3), ability: s.ability }));
    if (writeStars) {
      // 1 stella vincere; 2 e 3 vicine a quello che fa il bot (che non è perfetto)
      const s = sim.score;
      stars[L.n] = [1, Math.round((s * 0.6) / 1000) * 1000, Math.round((s * 0.82) / 1000) * 1000];
    }
  }
}
console.log(`${ok} livelli vinti`);
await Bun.write("src/solutions.json", JSON.stringify(sols, null, 0) + "\n");
if (writeStars) await Bun.write("src/stars.json", JSON.stringify(stars, null, 0) + "\n");
