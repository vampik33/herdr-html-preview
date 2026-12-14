// An HTML file's viewer tab, opened by herdr-file-tabs with props { file, on }: Rendered
// (Herdr's TextView: the HTML without CSS or scripts), Source (highlighted, read-only), or
// Snapshot (the page as headless Chrome draws it, full height, as an image). Reloads when the
// file changes on disk. Open in browser hands it to xdg-open.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { props, exec, readTextFile, theme, settings, home, appHome, notify } from "herdr";
import { MOD, MODES, renderable, snapshotPath, shownPath } from "./match.js";

const MAX_TEXT = 400000, RECHECK_MS = 2000, SNAPSHOT_WIDTH = 1280;
const LABEL = { rendered: "Rendered", source: "Source", snapshot: "Snapshot" };

export default class HtmlPreview extends View {
  init(_props, cx) {
    // props(), not init's argument (empty for a mod tab), and only here.
    const { file, on } = props() ?? {};
    this.file = file ?? null; this.on = on ?? null; this.mode = "rendered";
    this.stamp = null; this.checking = false; this.text = null; this.html = null; this.code = null; this.error = null;
    // Snapshot: { path, width, height, cut } once taken; `snapStamp` is the file version it shows.
    this.id = Math.random().toString(36).slice(2, 10); this.shots = 0;
    this.snap = null; this.snapStamp = null; this.snapping = false; this.snapError = null;
    if (!this.file) { this.error = "No file: this mod opens from herdr-file-tabs"; return; }
    this.check(cx);
    cx.timer.every(RECHECK_MS, cx => this.check(cx));
  }

  // Reloads when the file's mtime, size or inode changed, as file-tabs' viewer does. Where
  // stat fails the file is read once, and the read says whether it's there.
  check(cx) {
    if (this.checking) return;
    this.checking = true;
    cx.spawn(async cx => {
      try {
        const r = await exec("stat", ["-L", "-c", "%.9Y %s %i", this.file], { on: this.on });
        const stamp = r.code === 0 ? r.stdout.trim() : "unknown";
        if (stamp === this.stamp) return;
        this.stamp = stamp;
        await this.load();
        if (this.mode === "snapshot") this.snapshot(cx);
        cx.notify();
      } catch (e) { this.error = String(e); this.stamp = null; cx.notify(); }
      finally { this.checking = false; }
    });
  }

  async load() {
    const text = await readTextFile(this.file, { on: this.on });
    if (text === null) { this.error = "This file is no longer available"; return; }
    if (text.includes("\0")) { this.error = "Binary file · no text view"; return; }
    this.error = null;
    this.text = text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + "\n… (file truncated)" : text;
    this.html = renderable(this.text);
    if (this.code) { this.code.set_value(this.text); return; }
    const t = theme();
    this.code = EditorState.new({ language: "html", readonly: true, value: this.text,
      font_family: settings().font_family, font_size: 12,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
  }

  // Draws the file's current version in headless Chrome, once per version; a change while one
  // is drawn draws again after it. Each snapshot gets a new file (image() caches by path), and
  // the one it replaces is deleted.
  snapshot(cx) {
    if (this.on || this.snapping || this.snapStamp === this.stamp) return;
    this.snapping = true;
    const stamp = this.stamp, rel = snapshotPath(this.id, ++this.shots), root = appHome();
    cx.notify();
    cx.spawn(async cx => {
      try {
        await exec("mkdir", ["-p", `${root}/data/${MOD}`]);
        const r = await exec("node", [`${root}/mods/${MOD}/bin/snapshot.mjs`, this.file, `${root}/${rel}`, String(SNAPSHOT_WIDTH)], { timeout: 30000 });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `snapshot exited with ${r.code}`);
        const old = this.snap?.path;
        this.snap = { path: rel, ...JSON.parse(r.stdout) }; this.snapError = null; this.snapStamp = stamp;
        if (old) await exec("rm", ["-f", `${root}/${old}`]);
      } catch (e) { this.snapError = String(e.message ?? e); }
      finally {
        // A failed version isn't marked drawn: clicking Snapshot again retries it.
        this.snapping = false;
        if (this.mode === "snapshot" && this.stamp !== stamp) this.snapshot(cx);
        cx.notify();
      }
    });
  }

  show(mode, cx) {
    this.mode = mode;
    if (mode === "snapshot") this.snapshot(cx);
    cx.notify();
  }

  browse() {
    exec("setsid", ["-f", "xdg-open", this.file]).then(
      r => { if (r.code !== 0) notify({ title: "Can't open the browser", body: r.stderr || `xdg-open exited with ${r.code}`, level: "error" }); },
      e => notify({ title: "Can't open the browser", body: String(e), level: "error" }));
  }

  // Herdr drops this view's tasks when the tab closes, but a snapshot being drawn still writes
  // its file: a detached shell removes this view's snapshots once snapshot.mjs's 25 s limit
  // has passed, after the one shown is removed now.
  async close() {
    this.code?.release();
    const dir = `${appHome()}/data/${MOD}`;
    if (this.snap) await exec("rm", ["-f", `${appHome()}/${this.snap.path}`]).catch(() => null);
    if (this.snapping) await exec("setsid", ["-f", "sh", "-c", 'sleep 30; rm -f "$0"/snapshot-"$1"-*.png', dir, this.id]).catch(() => null);
  }

  button(id, label, selected, t, onClick) {
    return h_flex().id(id).h(24).px(10).flex_none().items_center().rounded(6).cursor_pointer().text_size(12)
      .border_1().border_color(t.border).when(selected, el => el.bg(t.hover)).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  body(t) {
    if (this.error) return div().p(12).text_color(t.dim).child(this.error);
    if (this.text === null) return div().p(12).text_color(t.dim).child("Loading file…");
    if (this.mode === "source") return Editor.new(this.code).flex_1().min_h(0);
    if (this.mode === "rendered") return div().id("html-rendered").flex_1().min_h(0).overflow_y_scrollbar().px(20).py(12)
      .child(TextView.html("html-rendered-text", this.html).selectable(true));
    const note = this.snapError ?? (this.snapping && !this.snap ? "Drawing the page in Chrome…" : null);
    if (!this.snap || this.snapError) return div().p(12).text_color(t.dim).child(note ?? "");
    return v_flex().id("html-snapshot").flex_1().min_h(0).overflow_scrollbar()
      .when(this.snap.cut, el => el.child(div().px(12).py(6).text_size(11).text_color(t.dim).child(`Page cut at ${this.snap.height}px`)))
      .child(image(this.snap.path).w(this.snap.width).h(this.snap.height).flex_none());
  }

  render() {
    const t = theme(), local = !this.on;
    return v_flex().id("html-preview").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(36).flex_none().px(12).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(this.file ? shownPath(this.file, local ? home() : null) : ""))
        .when(this.snapping && Boolean(this.snap), el => el.child(div().text_size(11).text_color(t.dim).child("Updating…")))
        .children(MODES.filter(m => local || m !== "snapshot").map(m => this.button(`html-${m}`, LABEL[m], this.mode === m, t, cx => this.show(m, cx))))
        .when(local && Boolean(this.file), el => el.child(this.button("html-browser", "Open in browser", false, t, () => this.browse()))))
      .child(this.body(t));
  }
}
