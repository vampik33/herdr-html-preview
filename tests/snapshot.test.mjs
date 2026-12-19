// bin/snapshot.mjs against the real headless Chrome; skipped where there's none on PATH.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SNAPSHOT = join(dirname(fileURLToPath(import.meta.url)), "../mods/html-preview/bin/snapshot.mjs");
const chrome = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]
  .some(c => spawnSync("sh", ["-c", 'command -v "$1"', "sh", c]).status === 0);
const scratch = () => mkdtempSync(join(tmpdir(), "html-preview-test-"));
const profiles = () => readdirSync(tmpdir()).filter(n => /^html-preview-(?!test-)/.test(n)).length;
const snap = (...args) => spawnSync(process.execPath, [SNAPSHOT, ...args], { encoding: "utf8", timeout: 40000 });
// A PNG's size, from its IHDR chunk.
const size = f => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test("draws the whole page, with its CSS, scripts and relative files, at the given width", { skip: !chrome }, () => {
  const dir = scratch(), before = profiles();
  writeFileSync(join(dir, "site.css"), ".tall { height: 3000px }");
  writeFileSync(join(dir, "a b.html"), '<link rel=stylesheet href="site.css"><body style="margin:0"><div class=tall></div><script>document.body.append(Object.assign(document.createElement("div"), {style: "height:500px"}))</script>');
  const r = snap(join(dir, "a b.html"), join(dir, "out.png"), "900");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { width: 900, height: 3500, cut: false });
  assert.deepEqual(size(join(dir, "out.png")), [900, 3500]);
  assert.equal(profiles(), before, "Chrome's profile folder is removed");
});

test("cuts a page taller than 16000 px and says so", { skip: !chrome }, () => {
  const dir = scratch();
  writeFileSync(join(dir, "long.html"), '<body style="margin:0"><div style="height:20000px"></div>');
  const r = snap(join(dir, "long.html"), join(dir, "out.png"));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { width: 1280, height: 16000, cut: true });
  assert.deepEqual(size(join(dir, "out.png")), [1280, 16000]);
});

test("waits for Chrome to finish writing its DevTools port", { skip: !chrome }, () => {
  // A fake google-chrome, first on PATH, leaves a half-written port file before the real one starts.
  const real = spawnSync("sh", ["-c", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" }).stdout.trim();
  for (const partial of ["", "9"]) {
    const dir = scratch(), bin = join(dir, "bin");
    // Test a valid executable path that cannot be inserted into single-quoted shell source.
    const launcher = join(dir, "browser's launcher");
    writeFileSync(launcher, '#!/bin/sh\nexec "$HTML_PREVIEW_REAL_CHROME" "$@"\n', { mode: 0o755 });
    mkdirSync(bin);
    writeFileSync(join(bin, "google-chrome"), `#!/bin/sh
for a; do case $a in --user-data-dir=*) d=\${a#--user-data-dir=};; esac; done
printf %s '${partial}' > "$d/DevToolsActivePort"
sleep 0.5
exec "$HTML_PREVIEW_CHROME_LAUNCHER" "$@"
`, { mode: 0o755 });
    writeFileSync(join(dir, "page.html"), '<body style="margin:0"><div style="height:1500px"></div>');
    const r = spawnSync(process.execPath, [SNAPSHOT, join(dir, "page.html"), join(dir, "out.png"), "400"],
      { encoding: "utf8", timeout: 40000, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`,
        HTML_PREVIEW_CHROME_LAUNCHER: launcher, HTML_PREVIEW_REAL_CHROME: real } });
    assert.equal(r.status, 0, `partial ${JSON.stringify(partial)}: ${r.stderr}`);
    assert.deepEqual(JSON.parse(r.stdout), { width: 400, height: 1500, cut: false });
  }
});

test("a missing file fails with a message and writes no image", { skip: !chrome }, () => {
  const dir = scratch(), r = snap(join(dir, "gone.html"), join(dir, "out.png"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /gone\.html/);
  assert.ok(!existsSync(join(dir, "out.png")));
});

test("bad arguments fail with the usage line", () => {
  for (const args of [[], ["a.html"], ["a.html", "o.png", "0"], ["a.html", "o.png", "wide"], ["a.html", "o.png", "99999"]]) {
    const r = snap(...args);
    assert.equal(r.status, 1, args.join(" "));
    assert.match(r.stderr, /usage/);
  }
});

test("no Chrome on PATH fails with a message", () => {
  const r = spawnSync(process.execPath, [SNAPSHOT, "a.html", "o.png"], { encoding: "utf8", env: { PATH: "/nonexistent" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /No Chrome or Chromium/);
});
