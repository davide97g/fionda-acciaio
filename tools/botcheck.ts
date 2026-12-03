// Il bot del browser (?bot) gioca ogni livello in Chromium headless, a velocità ×6: vince tutto?
//   bun run build && bun tools/botcheck.ts [livello...]
import { chromium } from "playwright";
import { spawn } from "node:child_process";

const root = new URL("..", import.meta.url).pathname;
const only = process.argv.slice(2).map(Number);
const PORT = 5378;
const srv = spawn("bunx", ["serve", "dist", "-l", String(PORT)], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const cache = `${process.env.HOME}/Library/Caches/ms-playwright`;
const shells = (await Array.fromAsync(new Bun.Glob("chromium_headless_shell-*/*/chrome-headless-shell").scan({ cwd: cache }))).sort();
const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_CHROME || (shells.length ? `${cache}/${shells.at(-1)}` : undefined), args: ["--mute-audio"] });
let ok = 0;
try {
  for (let n = 1; n <= 20; n++) {
    if (only.length && !only.includes(n)) continue;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.route(/\/api\//, (r) => r.fulfill({ contentType: "application/json", body: '{"rows":[],"total":0,"me":null,"next":null}' }));
    const page = await ctx.newPage();
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(`http://localhost:${PORT}/?livello=${n}&bot`);
    await page.waitForFunction(() => (window as any).__fa?.state().screen === "play", null, { timeout: 15000 });
    await page.evaluate(() => (window as any).__fa.fast(6));
    const t0 = Date.now();
    let st: any = null;
    while (Date.now() - t0 < 90000) {
      st = await page.evaluate(() => (window as any).__fa.state());
      if (st.screen === "win" || st.screen === "lose") break;
      if (st.screen === "card") await page.click("#card-go");
      await page.waitForTimeout(250);
    }
    const win = st.screen === "win";
    if (win) ok++;
    console.log(`${String(n).padStart(2)} ${win ? "VINTO" : st.screen === "lose" ? "perso" : "timeout"} punti ${st.score} stelle ${st.stars} ${errs.length ? "ERRORI " + errs.join(" | ") : ""}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.kill();
}
console.log(`${ok} vinti`);
