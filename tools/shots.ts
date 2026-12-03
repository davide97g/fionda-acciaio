// Screenshot del gioco in Chromium headless (nessuna finestra sullo schermo), in shots/.
// La classifica è finta (route su /api): niente punteggi veri inviati al server.
//   bun run build && bun tools/shots.ts [nome...]
import { chromium, type Page } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const only = process.argv.slice(2);
const PORT = 5379;
mkdirSync(`${root}shots`, { recursive: true });
const srv = spawn("bunx", ["serve", "dist", "-l", String(PORT)], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));

const NICKS = ["Tuono_92", "GiulyKaiju", "marcoBZ", null, "Ferro Vecchio", "lalla", "Zed", "pippo.dev", null];
function fakeBoard(url: string) {
  const limit = Number(new URL(url).searchParams.get("limit") || 5);
  const rows = NICKS.map((name, i) => ({ rank: i + 1, tag: `T${i}AB`, name, score: 1_400_000 - i * 117_000, floor: 60 - i * 4, combo: 20 - i, at: "" }));
  rows[6].tag = "ME00"; // io al 7°
  rows[6].name = "Davide";
  return {
    game: "fionda-acciaio",
    total: 42,
    rows: rows.slice(0, limit),
    me: { tag: "ME00", name: "Davide", score: rows[6].score, rank: 7 },
    next: { tag: rows[5].tag, name: rows[5].name, score: rows[5].score, rank: 6 },
  };
}

// il chrome-headless-shell già scaricato se quello di questa versione di Playwright manca
const glob = new Bun.Glob("chromium_headless_shell-*/*/chrome-headless-shell");
const cache = `${process.env.HOME}/Library/Caches/ms-playwright`;
const shells = (await Array.fromAsync(glob.scan({ cwd: cache }))).sort();
const executablePath = process.env.PW_CHROME || (shells.length ? `${cache}/${shells.at(-1)}` : undefined);
const browser = await chromium.launch({ headless: true, executablePath, args: ["--mute-audio"] });
const errs: string[] = [];
async function open(q: string, w = 1280, h = 720, save?: object, empty = false) {
  const mobile = w < 900 || h < 500;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
  await ctx.route(/\/api\//, (r) => {
    const u = r.request().url();
    return r.fulfill({ contentType: "application/json", body: JSON.stringify(u.includes("/leaderboard/") ? (empty ? { rows: [], total: 0, me: null, next: null } : fakeBoard(u)) : { rank: 7 }) });
  });
  await ctx.addInitScript((s) => {
    if (!s?.anon) localStorage.setItem("vg-player", JSON.stringify({ id: "00000000-0000-4000-8000-000000000000", nick: "Davide" }));
    if (s && !s.anon) localStorage.setItem("fionda-acciaio-save", JSON.stringify(s));
  }, (empty ? { anon: true } : save ?? null) as any);
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errs.push(`${q}: ${m.text()}`));
  page.on("pageerror", (e) => errs.push(`${q}: ${e.message}`));
  await page.goto(`http://localhost:${PORT}/${q}`);
  await page.waitForTimeout(1800);
  return page;
}
const snap = async (p: Page, name: string, dir = "shots") => {
  await p.screenshot({ path: `${root}${dir}/${name}.png` });
  console.log(`${dir}/${name}.png`);
  await p.context().close();
};
const fa = (p: Page, js: string) => p.evaluate(`(() => { const fa = window.__fa; ${js} })()`);
// stelle finte per il menu missioni
const stars = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [i + 1, (i % 3) + 1]));
const best = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [i + 1, 40000 + i * 6000]));
const SAVED = { stars, best, seen: { recluta: true, sciame: true, saetta: true, ordigno: true, cargo: true, falce: true, titano: true }, muted: false, world: 0 };
// tira con la soluzione del bot e aspetta
async function fire(p: Page, n: number, ms: number, ability = true) {
  const sol = (await Bun.file(`${root}src/solutions.json`).json())[n][0];
  await fa(p, `fa.fire(${(sol.angle * 180) / Math.PI}, ${sol.power});`);
  if (ability && sol.ability >= 0) {
    await p.waitForTimeout((sol.ability / 60) * 1000);
    await fa(p, "fa.ability();");
  }
  await p.waitForTimeout(ms);
}

const jobs: Record<string, () => Promise<void>> = {
  "01-titolo": async () => snap(await open("?muto"), "01-titolo"),
  // per la pagina itch: classifica vuota, niente nick inventati
  "itch-titolo": async () => snap(await open("?muto", 1280, 720, undefined, true), "01-titolo", "itch/screens"),
  "02-missioni": async () => {
    const p = await open("?muto", 1280, 720, SAVED);
    await p.click("#play");
    await p.waitForTimeout(500);
    await snap(p, "02-missioni");
  },
  "03-mira": async () => {
    const p = await open("?livello=3", 1280, 720, SAVED);
    await p.waitForTimeout(800);
    await p.mouse.move(500, 400);
    await p.mouse.down();
    await p.mouse.move(380, 470, { steps: 8 });
    await p.waitForTimeout(300);
    await snap(p, "03-mira");
  },
  "04-crollo": async () => {
    const p = await open("?livello=9", 1280, 720, SAVED);
    await p.waitForTimeout(600);
    await fire(p, 9, 2600);
    await snap(p, "04-crollo");
  },
  "05-boss": async () => {
    const p = await open("?livello=20", 1280, 720, SAVED);
    await p.waitForTimeout(800);
    await snap(p, "05-boss");
  },
  "06-vittoria": async () => {
    const p = await open("?livello=1&bot", 1280, 720, SAVED);
    await p.waitForFunction(() => (window as any).__fa.state().screen === "win", null, { timeout: 30000 });
    await p.waitForTimeout(1600);
    await snap(p, "06-vittoria");
  },
  "07-telefono": async () => {
    const p = await open("?livello=4", 844, 390, SAVED);
    await p.waitForTimeout(600);
    await fire(p, 4, 900);
    await snap(p, "07-telefono");
  },
  "08-telefono-titolo": async () => snap(await open("?muto", 844, 390), "08-telefono-titolo"),
  "09-verticale": async () => snap(await open("?livello=2", 390, 844, SAVED), "09-verticale"),
  "10-verticale-titolo": async () => snap(await open("?verticale", 390, 844), "10-verticale-titolo"),
  "11-telefono-vittoria": async () => {
    const p = await open("?livello=1&bot", 844, 390, SAVED);
    await p.waitForFunction(() => (window as any).__fa.state().screen === "win", null, { timeout: 30000 });
    await p.waitForTimeout(1600);
    await snap(p, "11-telefono-vittoria");
  },
  "12-scogliere": async () => {
    const p = await open("?livello=16", 1280, 720, SAVED);
    await p.waitForTimeout(600);
    await fire(p, 16, 2600);
    await snap(p, "12-scogliere");
  },
};
try {
  for (const [k, f] of Object.entries(jobs)) if (!only.length || only.some((o) => k.includes(o))) await f();
} finally {
  await browser.close();
  srv.kill();
}
if (errs.length) console.log("errori:\n" + errs.join("\n"));
