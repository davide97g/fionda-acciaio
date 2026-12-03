// Controlla che ogni livello stia in piedi da solo: 6 s senza tiri, con i danni accesi.
import { LEVELS } from "../src/levels";
import { Sim } from "../src/sim";
for (const L of LEVELS) {
  const s = new Sim(L);
  const p0 = new Map(s.ents.map((e) => [e.id, { ...e.body.getPosition() }]));
  const k0 = s.kaijuAlive(), b0 = s.ents.length;
  s.armed = true;
  for (let i = 0; i < 360; i++) s.tick();
  let moved = 0;
  for (const e of s.ents) { const p = p0.get(e.id)!; if (Math.hypot(p.x - e.body.getPosition().x, p.y - e.body.getPosition().y) > 0.15) { moved++; if (process.argv[2]) console.log("  ", e.kind, e.mat ?? e.size, p.x.toFixed(2), p.y.toFixed(2), "->", e.body.getPosition().x.toFixed(2), e.body.getPosition().y.toFixed(2)); } }
  const bad = moved || s.kaijuAlive() !== k0 || s.ents.length !== b0;
  console.log(`${String(L.n).padStart(2)} ${L.name.padEnd(22)} ${bad ? "INSTABILE" : "ok"} mossi ${moved} kaiju ${s.kaijuAlive()}/${k0} pezzi ${s.ents.length}/${b0}`);
}
