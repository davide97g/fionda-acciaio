// Fionda d'Acciaio: schermate, input (trascina e rilascia, tocca per l'abilità), camera, ciclo a passo fisso
// con interpolazione del disegno, salvataggio, classifica, bot.
import { Sim, DT, LAUNCH, PULL, MECHA, type Ev, type Shot } from "./sim";
import { LEVELS, WORLDS, type MechaKind } from "./levels";
import { Cam, Fx, draw, loadArt, IMG, type View } from "./render";
import { plan } from "./bot";
import * as A from "./audio";
import { player, setNick, submit, board, shownName, esc, type Board } from "./scores";
import SOLUTIONS from "./solutions.json";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const Q = new URLSearchParams(location.search);
const BOT = Q.has("bot");
const SHOT = Q.has("shot"); // per le catture: niente HUD
const hasPad = matchMedia("(pointer: coarse)").matches || Q.has("touch");
if (hasPad) {
  document.body.classList.add("has-pad");
  document.getElementById("hint")!.textContent = "Tocca lo schermo o il bottone: abilità";
}

// ---------- salvataggio ----------
const SAVE = "fionda-acciaio-save";
type Save = { best: Record<string, number>; stars: Record<string, number>; seen: Record<string, boolean>; muted: boolean; world: number };
let save: Save = { best: {}, stars: {}, seen: {}, muted: false, world: 0 };
try {
  save = { ...save, ...JSON.parse(localStorage.getItem(SAVE) || "{}") };
} catch {
  /* storage bloccato */
}
const persist = () => {
  try {
    localStorage.setItem(SAVE, JSON.stringify(save));
  } catch {
    /* pazienza */
  }
};
const totalScore = () => Object.values(save.best).reduce((a, b) => a + b, 0);
const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
const won = (n: number) => (save.stars[n] ?? 0) > 0;
const unlocked = (n: number) => n === 1 || won(n - 1) || Q.has("tutti");

// ---------- canvas ----------
const canvas = $<HTMLCanvasElement>("game");
const g = canvas.getContext("2d")!;
const cam = new Cam();
let dpr = 1;
function resize() {
  const r = canvas.getBoundingClientRect();
  const W = Math.max(1, r.width), H = Math.max(1, r.height);
  // tetto ~2,4 Mpx: sui Retina grandi il fill rate conta
  dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.4e6 / (W * H)));
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  cam.W = W;
  cam.H = H;
  aimCamera(true);
  checkRotate();
}

// ---------- stato di gioco ----------
type Screen = "loading" | "title" | "levels" | "card" | "play" | "win" | "lose" | "pause";
let screen: Screen = "loading";
let sim = new Sim(LEVELS[0]);
let levelN = 1;
const fx = new Fx();
fx.onThunder = (d) => A.thunder(d);
let acc = 0;
let slow = 0; // secondi di rallentatore
let hop = 1; // 0..1 il prossimo mecha salta sulla fionda
let endTimer = -1;
let lastPhase = sim.phase;
let drag: { id: number; x0: number; y0: number; k: number; dx: number; dy: number } | null = null;
let pulled: { x: number; y: number; angle: number; power: number } | null = null;
let bounds = { x0: 0, x1: 30, y1: 8 };
let botGen: Generator<void, Shot> | null = null;
let botShot: Shot | null = null;
let botAnim = 0;
let botAbility = -1;
let shotsFired = 0;
let fast = 1; // per i test: passi per fotogramma
let time = 0;
let paused = false;
let titleDemo = true;

function computeBounds() {
  let x0 = 99, x1 = 0, y1 = 4;
  // i pezzi volati lontano non allargano la vista: conta quello che sta vicino ai kaiju
  let kx = 0;
  for (const e of sim.ents) if (e.kind === "kaiju") kx = Math.max(kx, e.body.getPosition().x + e.r);
  for (const e of sim.ents) {
    const p = e.body.getPosition();
    if (kx && e.kind === "block" && p.x > kx + 4) continue;
    x0 = Math.min(x0, p.x - e.w / 2);
    x1 = Math.max(x1, p.x + e.w / 2);
    y1 = Math.max(y1, p.y + e.h / 2);
  }
  for (const p of sim.level.ground ?? []) x1 = Math.max(x1, p.x1);
  bounds = { x0, x1, y1 };
}

function aimCamera(snap = false) {
  const x1 = bounds.x1 + 2.2;
  const y1 = Math.max(bounds.y1 + 2.5, 8);
  cam.fit(-4.6, x1, -1.6, y1);
  if (snap) cam.update(0, true);
}

function startLevel(n: number) {
  levelN = n;
  const L = LEVELS[n - 1];
  sim = new Sim(L);
  computeBounds();
  acc = 0;
  slow = 0;
  hop = 0;
  endTimer = -1;
  drag = null;
  pulled = null;
  botGen = null;
  botShot = null;
  botAbility = -1;
  shotsFired = 0;
  fx.ps.length = 0;
  fx.pops.length = 0;
  fx.trail = [];
  fx.lastTrail = [];
  lastPhase = sim.phase;
  titleDemo = false;
  // la camera parte larga sulla fortezza e torna alla fionda
  cam.fit(bounds.x0 - 4, bounds.x1 + 4, -1.8, Math.max(bounds.y1 + 3, 9));
  cam.update(0, true);
  aimCamera();
  $("lvl-name").textContent = `${L.world + 1}-${((n - 1) % 10) + 1} · ${L.name}`;
  $("best").textContent = save.best[n] ? `Record ${save.best[n].toLocaleString("it-IT")}` : " ";
  $("boss").hidden = !sim.bossAlive();
  if (sim.bossAlive()) $("boss-name").textContent = L.name.toUpperCase();
  A.music(L.world ? "w1" : "w0");
  if (L.intro && !save.seen[L.intro] && !BOT) showCard(L.intro);
  else show("play");
  toast(sim.bossAlive() ? "BOSS!" : `${L.world + 1}-${((n - 1) % 10) + 1}`);
}

function showCard(mk: MechaKind) {
  const s = MECHA[mk];
  ($("card-img") as HTMLImageElement).src = `./art/${mk}.png`;
  $("card-name").textContent = s.name;
  $("card-ab").textContent = `Abilità: ${s.ability}`;
  $("card-desc").textContent = s.desc;
  save.seen[mk] = true;
  persist();
  show("card");
}

function show(s: Screen) {
  screen = s;
  for (const id of ["title", "levels", "card", "win", "lose", "pause"]) $(id).hidden = id !== s;
  $("loading").hidden = s !== "loading";
  $("hud").hidden = SHOT || !(s === "play" || s === "pause");
  $("pad").hidden = !hasPad || !(s === "play");
  paused = s === "pause" || s === "card";
  const was = document.body.classList.contains("playing");
  document.body.classList.toggle("playing", s === "play" || s === "pause" || s === "card");
  if (was !== document.body.classList.contains("playing")) resize();
  if (s === "title") {
    A.music("menu");
    void refreshBoard("board-title", true);
  }
  if (s === "levels") renderLevels();
  checkRotate();
}

function toast(t: string) {
  const el = $("toast");
  el.innerHTML = "";
  const s = document.createElement("span");
  s.className = "disp";
  s.textContent = t;
  el.append(s);
}

// ---------- menu livelli ----------
let tabWorld = save.world ?? 0;
function renderLevels() {
  const tabs = $("tabs");
  tabs.innerHTML = "";
  WORLDS.forEach((w, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${i + 1} · ${w.name}`;
    b.className = i === tabWorld ? "on" : "";
    b.disabled = !unlocked(i * 10 + 1);
    b.onclick = () => {
      A.click();
      tabWorld = i;
      renderLevels();
    };
    tabs.append(b);
  });
  const grid = $("grid");
  grid.innerHTML = "";
  for (let i = 0; i < 10; i++) {
    const n = tabWorld * 10 + i + 1;
    const L = LEVELS[n - 1];
    const b = document.createElement("button");
    b.type = "button";
    const open = unlocked(n);
    b.className = `lv${i === 9 ? " boss" : ""}${open ? "" : " lock"}`;
    const st = save.stars[n] ?? 0;
    b.innerHTML = open
      ? `<b>${i === 9 ? "☠" : i + 1}</b><span class="st">${[0, 1, 2].map((k) => `<i class="${k < st ? "on" : ""}">★</i>`).join("")}</span>${i === 9 ? `<small>${esc(L.name)}</small>` : ""}`
      : `<b>🔒</b>`;
    b.title = L.name;
    if (open)
      b.onclick = () => {
        A.click();
        save.world = tabWorld;
        persist();
        startLevel(n);
      };
    grid.append(b);
  }
  $("total").textContent = `★ ${totalStars()}/${LEVELS.length * 3} · Totale ${totalScore().toLocaleString("it-IT")}`;
}

// Classifica "a podio" (spec della serie): i primi tre sui gradini (2° · 1° · 3°), sotto la lista, poi la tua riga
// e quanto manca per superare chi ti sta davanti. mini = schermata iniziale: podio piccolo + due righe.
const fmt = (n: number) => n.toLocaleString("it-IT");
const TU = `<span class="pill">TU</span>`;
const who = (r: { tag: string; name: string | null }, me: boolean) => `<b class="nm${r.name?.trim() ? "" : " anon"}"><i>${esc(shownName(r))}</i>${me ? TU : ""}</b>`;
async function refreshBoard(id: string, mini: boolean) {
  const el = $(id);
  const b: Board | null = await board(10);
  if (!b || !b.rows.length) {
    el.innerHTML = `<p class="lb-empty">${b ? "Ancora nessuno: il primo sei tu" : "Classifica non raggiungibile"}</p>`;
    return;
  }
  const pods = b.rows
    .slice(0, 3)
    .map((r, i) => `<div class="pod p${i + 1}${r.me ? " me" : ""}">${i === 0 ? `<div class="crown">♛</div>` : ""}<div class="who">${who(r, !!r.me)}</div><div class="pts">${fmt(r.score)}</div><div class="block">${r.rank}</div></div>`)
    .join("");
  // lista: almeno fino al 6°, di più se c'è altezza
  const more = mini ? 2 : innerHeight >= 860 ? 7 : innerHeight >= 700 ? 5 : innerHeight >= 520 ? 3 : 2;
  const rest = b.rows.slice(3, 3 + more);
  let list = rest.map((r) => `<li class="${r.me ? "me" : ""}"><span>${r.rank}</span>${who(r, !!r.me)}<em>${fmt(r.score)}</em></li>`).join("");
  const shown = b.rows.slice(0, 3 + more).some((r) => r.me);
  if (b.me && b.me.rank && !shown) list += `<li class="gap">···</li><li class="me"><span>${b.me.rank}</span>${who(b.me, true)}<em>${fmt(b.me.score)}</em></li>`;
  let next = "";
  if (!mini && b.me && b.me.rank) {
    if (b.me.rank === 1) next = "Sei in testa!";
    else if (b.next) next = `+${fmt(b.next.score - b.me.score + 1)} punti e superi "${esc(shownName(b.next))}" (${b.next.rank}°)`;
  }
  el.innerHTML = `<div class="podium">${pods}</div>${list ? `<ol class="lb-list">${list}</ol>` : ""}${next ? `<p class="lb-next">${next}</p>` : ""}`;
}

// ---------- fine livello ----------
function finish(win: boolean) {
  if (!win) {
    A.lose();
    show("lose");
    if (BOT) setTimeout(() => screen === "lose" && startLevel(levelN), 1500);
    return;
  }
  A.win();
  const L = sim.level;
  const sc = sim.score;
  const stars = sc >= L.stars[2] ? 3 : sc >= L.stars[1] ? 2 : 1;
  const rec = sc > (save.best[levelN] ?? 0);
  if (rec) save.best[levelN] = sc;
  save.stars[levelN] = Math.max(save.stars[levelN] ?? 0, stars);
  persist();
  const left = L.mechas.length - sim.queue;
  $("win-title").textContent = L.n % 10 === 0 ? "BOSS ABBATTUTO!" : "FORTEZZA CADUTA!";
  $("win-bonus").textContent = left ? `Mecha rimasti ×${left}: +${(left * 10000).toLocaleString("it-IT")}` : " ";
  $("win-rec").textContent = rec ? "NUOVO RECORD!" : `Record ${(save.best[levelN] ?? 0).toLocaleString("it-IT")}`;
  ($("win-next") as HTMLButtonElement).hidden = levelN >= LEVELS.length;
  const starEls = [...$("win-stars").children] as HTMLElement[];
  starEls.forEach((s) => s.classList.remove("on"));
  show("win");
  // conteggio del punteggio e stelle una alla volta
  const t0 = performance.now();
  const count = () => {
    const k = Math.min(1, (performance.now() - t0) / 900);
    $("win-score").textContent = Math.round(sc * k).toLocaleString("it-IT");
    if (k < 1 && screen === "win") requestAnimationFrame(count);
  };
  count();
  for (let i = 0; i < stars; i++)
    setTimeout(() => {
      starEls[i].classList.add("on");
      A.star(i);
    }, 500 + i * 380);
  // classifica: la somma dei record di tutti i livelli
  void submit(totalScore(), totalStars(), Object.keys(save.stars).filter((k) => save.stars[k] > 0).length).then(() => refreshBoard("board-win", false));
  void refreshBoard("board-win", false);
  if (BOT) setTimeout(() => screen === "win" && levelN < LEVELS.length && startLevel(levelN + 1), 3000);
}

// ---------- eventi della simulazione ----------
let hurtT = 0;
function handle(ev: Ev) {
  switch (ev.t) {
    case "hit":
      A.hit(ev.mat, ev.p);
      cam.shake = Math.min(1.6, cam.shake + Math.min(0.5, ev.p / 70));
      if (ev.p > 12) fx.sparks(ev.x, ev.y, 5);
      break;
    case "break":
      fx.debris(ev.x, ev.y, ev.w, ev.h, ev.a, ev.mat, ev.vx, ev.vy);
      A.shatter(ev.mat);
      cam.shake = Math.min(1.6, cam.shake + 0.2);
      break;
    case "kaiju":
      fx.kaijuPoof(ev.x, ev.y, ev.r);
      A.kaijuDie(!!ev.boss);
      cam.shake = Math.min(2, cam.shake + (ev.boss ? 1.4 : 0.4));
      if (ev.boss) toast("K.O.!");
      if (ev.last) {
        slow = 1.4;
        slowAt = { x: ev.x, y: ev.y };
      }
      break;
    case "boom":
      fx.boom(ev.x, ev.y, ev.r);
      A.boom(ev.r / 4);
      cam.shake = Math.min(2.4, cam.shake + 1.4);
      break;
    case "launch":
      A.launch();
      fx.lastTrail = fx.trail;
      fx.trail = [];
      fx.trailMk = ev.mk;
      break;
    case "ability":
      if (ev.mk !== "ordigno") A.ability(ev.mk);
      fx.sparks(ev.x, ev.y, 14, MECHA[ev.mk].glow);
      fx.white = Math.max(fx.white, 0.15);
      break;
    case "score":
      fx.pop(ev.x, ev.y, ev.pts.toLocaleString("it-IT"), ev.big);
      break;
    case "splash":
      fx.splash(ev.x, ev.p);
      A.splash();
      break;
  }
}
let slowAt: { x: number; y: number } | null = null;

function stepSim() {
  if (botAbility >= 0 && sim.phase === "fly" && sim.flyStep === botAbility) {
    sim.ability();
    botAbility = -1;
  }
  sim.tick();
  for (const ev of sim.events) handle(ev);
  sim.events.length = 0;
  // urletti dei kaiju colpiti
  if (time - hurtT > 0.25)
    for (const e of sim.ents)
      if (e.kind === "kaiju" && e.lastHurt === sim.step) {
        A.kaijuHurt();
        hurtT = time;
        break;
      }
  const c = sim.current;
  if (c && !c.dead && sim.phase === "fly") {
    const p = c.body.getPosition();
    fx.trail.push({ x: p.x, y: p.y });
    if (c.impactStep === undefined) fx.trailAge = 0;
    if (fx.trail.length > 400) fx.trail.shift();
  }
  if (sim.phase !== lastPhase) {
    if (sim.phase === "aim") {
      computeBounds();
      hop = 0;
      botAbility = -1;
    }
    if (sim.phase === "win" || sim.phase === "lose") endTimer = sim.phase === "win" ? 1.1 : 1.4;
    lastPhase = sim.phase;
  }
  const boss = sim.bossAlive();
  if (boss) ($("boss-hp") as HTMLElement).style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
  else if (!$("boss").hidden) ($("boss-hp") as HTMLElement).style.width = "0%";
}

// ---------- mira ----------
const fullDrag = () => Math.max(90, Math.min(200, Math.min(cam.W, cam.H) * 0.3));
function setPull(dx: number, dy: number) {
  // dx, dy in pixel dello schermo (verso dove tiri l'elastico)
  const len = Math.hypot(dx, dy);
  const k = Math.min(1, len / fullDrag());
  if (len < 4) {
    pulled = null;
    return;
  }
  const ux = dx / len, uy = -dy / len;
  let px = LAUNCH.x + ux * k * PULL, py = LAUNCH.y + uy * k * PULL;
  py = Math.max(0.5, py);
  const angle = Math.atan2(LAUNCH.y - py, LAUNCH.x - px);
  const power = Math.min(1, Math.hypot(px - LAUNCH.x, py - LAUNCH.y) / PULL);
  if (!pulled || Math.abs(pulled.power - power) > 0.04) A.stretch(power);
  pulled = { x: px, y: py, angle, power };
}
function release() {
  if (pulled && pulled.power > 0.18) {
    sim.launch(pulled.angle, pulled.power);
    shotsFired++;
    $("hint").classList.remove("off");
    setTimeout(() => $("hint").classList.add("off"), 2600);
  }
  pulled = null;
  drag = null;
}
const canAim = () => screen === "play" && !paused && sim.phase === "aim" && hop >= 1 && !BOT;

function tryAbility() {
  if (screen !== "play" || paused) return;
  sim.ability();
}

canvas.addEventListener("pointerdown", (e) => {
  A.initAudio();
  if (screen !== "play" || paused) return;
  if (sim.phase === "fly") {
    tryAbility();
    return;
  }
  if (!canAim()) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, k: 0, dx: 0, dy: 0 };
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.dx = e.clientX - drag.x0;
  drag.dy = e.clientY - drag.y0;
  if (canAim()) setPull(drag.dx, drag.dy);
});
const up = (e: PointerEvent) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (canAim()) release();
  drag = null;
  pulled = null;
};
canvas.addEventListener("pointerup", up);
canvas.addEventListener("pointercancel", (e) => {
  if (drag && e.pointerId === drag.id) {
    drag = null;
    pulled = null;
  }
});
$("abil").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  A.initAudio();
  tryAbility();
});
// iOS sblocca l'audio solo su certi gesti
for (const ev of ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const) window.addEventListener(ev, () => A.initAudio(), { passive: true });

window.addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement)?.tagName === "INPUT") return;
  const k = e.key.toLowerCase();
  if (k === " ") {
    e.preventDefault();
    if (screen === "play") tryAbility();
    else if (screen === "card") $("card-go").click();
    else if (screen === "win") $("win-next").click();
    else if (screen === "lose") $("lose-retry").click();
  } else if (k === "r" && (screen === "play" || screen === "lose" || screen === "win")) startLevel(levelN);
  else if ((k === "p" || k === "escape") && screen === "play") show("pause");
  else if ((k === "p" || k === "escape") && screen === "pause") show("play");
  else if (k === "m") toggleMute();
});

// ---------- bottoni ----------
function toggleMute() {
  save.muted = !A.isMuted();
  A.setMuted(save.muted);
  persist();
  $("mute-path").setAttribute("d", save.muted ? "M4 9h4l5-4v14l-5-4H4zM16 9l6 6M22 9l-6 6" : "M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12");
}
A.setMuted(save.muted);
if (save.muted) {
  save.muted = !save.muted;
  toggleMute();
}
$("mute").onclick = () => toggleMute();
$("restart").onclick = () => startLevel(levelN);
$("pause-btn").onclick = () => show("pause");
$("p-resume").onclick = () => show("play");
$("p-retry").onclick = () => startLevel(levelN);
$("p-levels").onclick = () => show("levels");
$("card-go").onclick = () => {
  A.click();
  show("play");
};
$("win-next").onclick = () => startLevel(Math.min(LEVELS.length, levelN + 1));
$("win-retry").onclick = () => startLevel(levelN);
$("win-levels").onclick = () => {
  tabWorld = sim.level.world;
  show("levels");
};
$("lose-retry").onclick = () => startLevel(levelN);
$("lose-levels").onclick = () => show("levels");
$("lv-back").onclick = () => show("title");
const nickIn = $<HTMLInputElement>("nick");
nickIn.value = player().nick ?? "";
$("nick-form").addEventListener("submit", (e) => {
  e.preventDefault();
  A.initAudio();
  A.click();
  setNick(nickIn.value);
  nickIn.blur();
  // ricomincia da dove eri rimasto
  let next = 1;
  while (next < LEVELS.length && won(next)) next++;
  tabWorld = LEVELS[next - 1].world;
  show("levels");
});
let rotateSkip = false;
$("rotate-skip").onclick = () => {
  rotateSkip = true;
  checkRotate();
};
function checkRotate() {
  const portrait = cam.H > cam.W * 1.1 && hasPad && !rotateSkip && !Q.has("verticale");
  $("rotate").hidden = !portrait || screen === "loading";
}

// ---------- bot ----------
function botFrame(dt: number) {
  if (!BOT || screen !== "play" || paused || sim.phase !== "aim" || hop < 1) return;
  if (!botShot) {
    if (!botGen) {
      const sols = (SOLUTIONS as unknown as Record<string, Shot[]>)[String(levelN)];
      botGen = plan(sim, { budget: 1, hint: sols?.[shotsFired] });
    }
    const t0 = performance.now();
    while (performance.now() - t0 < 12) {
      const r = botGen.next();
      if (r.done) {
        botShot = r.value;
        botGen = null;
        botAnim = 0;
        break;
      }
    }
    return;
  }
  // tira l'elastico in 0,8 s, poi lascia
  botAnim += dt / 0.8;
  const k = Math.min(1, botAnim);
  const e = 1 - Math.pow(1 - k, 3);
  const a = botShot.angle, p = botShot.power * e;
  const px = LAUNCH.x - Math.cos(a) * p * PULL, py = LAUNCH.y - Math.sin(a) * p * PULL;
  if (Math.random() < 0.3) A.stretch(p);
  pulled = { x: px, y: py, angle: a, power: botShot.power };
  if (botAnim >= 1.25) {
    sim.launch(botShot.angle, botShot.power);
    shotsFired++;
    botAbility = botShot.ability;
    botShot = null;
    pulled = null;
  }
}

// ---------- ciclo ----------
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;
  const playing = screen === "play" && !paused;
  const ts = slow > 0 ? 0.22 : 1;
  if (playing || titleDemo) {
    if (slow > 0) slow -= dt;
    acc += dt * ts * fast;
    let n = 0;
    while (acc >= DT && n < 8 * fast) {
      stepSim();
      acc -= DT;
      n++;
    }
    if (n >= 8 * fast) acc = 0;
    if (hop < 1 && sim.phase === "aim") {
      hop = Math.min(1, hop + dt * 2.2);
      if (hop >= 1) A.click();
    }
    botFrame(dt);
    if (endTimer > 0 && slow <= 0) {
      endTimer -= dt * fast;
      if (endTimer <= 0) finish(sim.phase === "win");
    }
  }
  updateCamera(dt);
  fx.update(dt * ts, cam);
  // HUD
  if (screen === "play") {
    $("score").textContent = sim.score.toLocaleString("it-IT");
    const can = sim.canAbility();
    $("abil").classList.toggle("on", can);
    const mk = sim.current?.mk ?? sim.nextMecha;
    if (mk && hasPad) {
      const img = $("abil-img") as HTMLImageElement;
      if (!img.src.endsWith(`/${mk}.png`)) img.src = `./art/${mk}.png`;
      $("abil-name").textContent = MECHA[mk].ability.toUpperCase();
    }
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const L = sim.level;
  const showSling = sim.phase === "aim" && !!sim.nextMecha;
  const view: View = {
    pull: pulled ? { x: pulled.x, y: pulled.y } : null,
    aiming: true,
    next: showSling ? sim.nextMecha : null,
    queue: L.mechas.slice(sim.queue + (showSling ? 1 : 0)),
    preview: pulled && !BOT ? { angle: pulled.angle, power: pulled.power } : pulled && BOT ? { angle: pulled.angle, power: pulled.power } : null,
    world: L.world,
    t: time,
    hop,
  };
  draw(g, cam, sim, fx, Math.min(1, acc / DT), view);
}

function updateCamera(dt: number) {
  if (titleDemo || screen === "title" || screen === "levels") {
    // panoramica lenta sulla fortezza
    const k = (Math.sin(time * 0.12) + 1) / 2;
    cam.fit(-6 + k * 10, bounds.x1 + 2 + k * 4, -1.8, Math.max(bounds.y1 + 4, 10));
    cam.update(dt);
    return;
  }
  const c = sim.current;
  if (slow > 0 && slowAt) {
    cam.follow(slowAt.x, slowAt.y, 18);
  } else if (sim.phase === "fly" && c && !c.dead && c.impactStep === undefined) {
    const p = c.body.getPosition();
    const fitW = bounds.x1 + 3 + 6.5;
    cam.follow(Math.max(p.x + 5, 8), p.y - 2, Math.min(fitW, 34));
    // non oltre la fortezza: tiene in vista anche il bersaglio
    cam.tx = Math.min(cam.tx, bounds.x1 + 4);
  } else if (sim.phase === "fly") {
    const y1 = Math.max(bounds.y1 + 2.5, 9);
    cam.fit(bounds.x0 - 7, bounds.x1 + 4, -1.8, y1);
  } else aimCamera();
  cam.update(dt);
}

// ---------- test e video ----------
declare global {
  interface Window {
    __fa: unknown;
  }
}
window.__fa = {
  state: () => ({ screen, level: levelN, phase: sim.phase, score: sim.score, kaiju: sim.kaijuAlive(), queue: sim.queue, mechas: sim.level.mechas.length, hop, stars: save.stars[levelN] ?? 0 }),
  start: (n: number) => startLevel(n),
  fire: (angleDeg: number, power: number) => {
    hop = 1;
    sim.launch((angleDeg * Math.PI) / 180, power);
  },
  ability: () => sim.ability(),
  fast: (n: number) => (fast = Math.max(1, n)),
  save: () => save,
  sim: () => sim,
  show: (s: Screen) => show(s),
};

// ---------- avvio ----------
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => setTimeout(resize, 200));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "play" && !BOT) show("pause");
});
Promise.race([loadArt(), new Promise((r) => setTimeout(r, 6000))]).then(() => {
  void IMG;
  resize();
  computeBounds();
  const lv = Number(Q.get("livello") || Q.get("level") || 0);
  if (lv >= 1 && lv <= LEVELS.length) startLevel(lv);
  else if (BOT) startLevel(1);
  else {
    // dietro al titolo la fortezza del primo boss
    sim = new Sim(LEVELS[9]);
    computeBounds();
    titleDemo = true;
    show("title");
  }
  requestAnimationFrame(frame);
});
resize();
