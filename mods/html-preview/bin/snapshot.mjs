// Renders HTML file argv[2] in headless Chrome at argv[4] CSS px wide (default 1280) and saves
// the whole page, up to MAX_HEIGHT px tall, as PNG argv[3]. Prints {"width","height","cut"}.
// Chrome: the first of CHROMES on PATH. Exits 1 with a message.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CHROMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];
const MAX_HEIGHT = 16000, TIMEOUT_MS = 25000;
const [file, out, w] = process.argv.slice(2);
const width = Number(w ?? 1280);
const fail = msg => { process.stderr.write(msg + "\n"); process.exit(1); };
if (!file || !out || !(width >= 100 && width <= 4000)) fail("usage: snapshot.mjs <file.html> <out.png> [width]");

const chrome = CHROMES.find(c => spawnSync("sh", ["-c", 'command -v "$1"', "sh", c]).status === 0);
if (!chrome) fail(`No Chrome or Chromium on PATH (${CHROMES.join(", ")})`);

const profile = mkdtempSync(join(tmpdir(), "html-preview-"));
const proc = spawn(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
  "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
  { stdio: "ignore", detached: true });
let exited = false;
proc.on("exit", () => { exited = true; });
proc.on("error", e => done(`Can't start ${chrome}: ${e.message}`));

function done(error, result) {
  try { if (!exited) process.kill(-proc.pid, "SIGKILL"); } catch {}
  rmSync(profile, { recursive: true, force: true });
  if (error) fail(error);
  process.stdout.write(JSON.stringify(result) + "\n");
  process.exit(0);
}
setTimeout(() => done(`Timed out after ${TIMEOUT_MS / 1000} s`), TIMEOUT_MS).unref();

const pause = ms => new Promise(r => setTimeout(r, ms));
async function port() {
  // Chrome writes the port it picked here once it listens. The file can be read before Chrome
  // has finished writing it, so wait for the whole port line.
  for (;;) {
    if (exited) throw new Error(`${chrome} exited before it started`);
    try {
      const line = /^(\d+)\n/.exec(readFileSync(join(profile, "DevToolsActivePort"), "utf8"));
      if (line) return line[1];
    } catch {}
    await pause(50);
  }
}

try {
  const p = await port();
  const page = (await (await fetch(`http://127.0.0.1:${p}/json/list`)).json()).find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("DevTools connection failed")); });
  let next = 0;
  const waiting = new Map(), events = new Map();
  ws.onmessage = m => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const [ok, no] = waiting.get(msg.id); waiting.delete(msg.id);
      msg.error ? no(new Error(msg.error.message)) : ok(msg.result);
    } else if (msg.method) events.get(msg.method)?.();
  };
  const send = (method, params = {}) => new Promise((ok, no) => {
    const id = ++next; waiting.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params }));
  });
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  const loaded = new Promise(ok => events.set("Page.loadEventFired", ok));
  const nav = await send("Page.navigate", { url: pathToFileURL(resolve(file)).href });
  if (nav.errorText) throw new Error(`Can't load ${file}: ${nav.errorText}`);
  await loaded;
  await send("Runtime.evaluate", { expression: "document.fonts.ready.then(() => true)", awaitPromise: true });
  const { cssContentSize } = await send("Page.getLayoutMetrics");
  const full = Math.max(1, Math.ceil(cssContentSize.height)), height = Math.min(full, MAX_HEIGHT);
  const shot = await send("Page.captureScreenshot",
    { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } });
  writeFileSync(out, Buffer.from(shot.data, "base64"));
  ws.close();
  done(null, { width, height, cut: full > height });
} catch (e) { done(e.message); }
