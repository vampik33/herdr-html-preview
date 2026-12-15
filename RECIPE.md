# HTML preview

HTML files open in a tab of their own with three views: Rendered (Herdr's text view: no CSS, no scripts), Source (highlighted, read-only) and Snapshot (the page drawn by headless Chrome, as a full-height image), plus an Open in browser button. It's opened by herdr-file-tabs, which routes `.html` and `.htm` here when this mod is installed. Linux only.

![HTML preview](preview.png)

This file is the brief: enough to build HTML preview from an empty folder. The files next to it are one build of it. If they don't work on your Herdr, or you want it different, build it again from here.

## What you see

- A tab whose only pane is the viewer: a 36px header with the file's path (12px, `dim`, `~/` for the home folder), then the buttons "Rendered", "Source", "Snapshot" and "Open in browser" (24px, 6px radius, 1px `border`, `hover`; the current view's button has the `hover` background). In a space on another machine, Snapshot and Open in browser are hidden.
- Rendered (the default): `TextView.html` of the file without `<head>`, comments, and `<script>`, `<style>`, `<template>`, `<noscript>` with their content: selectable, scrolling, 20px side padding.
- Source: a read-only `Editor` (language `html`, 12px, the settings' font, syntax colors from the theme's ANSI colors as in file-tabs).
- Snapshot: "Drawing the page in Chrome…" until the first image, then the image at its own size (1280 px wide) in a container that scrolls both ways; "Updating…" in the header while a newer one is drawn; "Page cut at 16000px" (11px, `dim`) above a cut page. A failure shows its message in place of the image.
- Failures in place of the view: "This file is no longer available", "Binary file · no text view", "No file: this mod opens from herdr-file-tabs". Open in browser failing shows an error toast "Can't open the browser".

## How it behaves

- Props `{ file, on }`, read with `props()` in `init` (init's own argument is empty for a mod tab).
- Every 2 s, `stat -L -c '%.9Y %s %i'` on the file's machine; when that changes (or stat fails, once), `readTextFile` again, cut at 400,000 characters with "… (file truncated)"; the editor keeps its state (`set_value`). This is file-tabs' viewer loop.
- Snapshot, on this computer only: drawn when the view is opened and again whenever the file changed while the view is shown; never two at once (a change during one draws again after it); a failure is retried when Snapshot is clicked again or the file changes. Herdr drops a view's tasks when its tab closes, but Chrome still writes the snapshot being drawn: closing while one is drawn starts `setsid -f sh -c 'sleep 30; rm -f "$0"/snapshot-"$1"-*.png' <dir> <id>`, after snapshot.mjs's 25 s limit. `node <app home>/mods/html-preview/bin/snapshot.mjs <file> <app home>/data/html-preview/snapshot-<id>-<n>.png 1280` (`exec` timeout 30 s). The image is shown with `image("data/html-preview/snapshot-<id>-<n>.png")`: `image()` resolves against the app's folder, and caches by path, so every snapshot gets a new name and the one it replaces is deleted. Closing the tab deletes the last one.
- `bin/snapshot.mjs`: the first of `google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser` on `PATH`, started `--headless=new --remote-debugging-port=0` with a `mktemp` profile; the port comes from the profile's `DevToolsActivePort`; then over DevTools (Node's built-in `WebSocket`): `Emulation.setDeviceMetricsOverride` (width, 800 tall, scale 1), `Page.navigate` to the file's `file://` URL, `Page.loadEventFired`, `document.fonts.ready`, `Page.getLayoutMetrics` (`cssContentSize.height`, capped at 16,000) and `Page.captureScreenshot` with `captureBeyondViewport` and that clip. Prints `{"width","height","cut"}`. Chrome is killed (its process group) and the profile removed on every exit; the whole run gives up after 25 s. Bad arguments, no Chrome, a load error or a timeout: exit 1 with the message on stderr.
- Open in browser: `setsid -f xdg-open <file>`.

## Built from

- **One mod**, `mods/html-preview/`, with `main.js`, `match.js`, `mod.json` (`{ "place": "none", "title": "HTML preview" }`) and `bin/snapshot.mjs`. No layout change.
- **Its opener**: herdr-file-tabs' `viewerMod(file, installed)`: `html-preview` for `/\.html?$/i` when `<app home>/mods/html-preview/mod.json` exists, opening `tab.new { name, space, mod: "html-preview", props: { file, on } }` and reusing a tab of that name holding an `html-preview` pane.
- **Shared, pure:** `match.js`: `MOD`, `MODES`, `isHtml`, `renderable(html)` (removes the hidden elements until nothing changes), `snapshotPath(id, n)`, `shownPath(file, home)`. `tests/match.test.mjs` covers them, with fast-check properties for `renderable` (outside a closed title or textarea, its output opens no hidden element or comment; without either, it matches the implementation before they were kept; idempotent; text without `<` unchanged; never longer); `tests/snapshot.test.mjs` runs `bin/snapshot.mjs` against the real Chrome. `npm test`.
- Herdr functions: `props`, `exec`, `readTextFile`, `theme`, `settings`, `home`, `appHome`, `notify`; gpui-kit `image`, `TextView.html`, `EditorState`/`Editor`.

## Watch out

- Herdr has no web view and `TextView.html` ignores CSS: anything in `<style>`, `<script>` or `<head>` would show as text, so strip it first. Strip to the end when the tag is unclosed (even `<head` with no `>`), and repeat until nothing changes, or `<scr<script></script>ipt>` splices a new tag together.
- Chrome's `--screenshot` flag only draws the window; a full page needs DevTools' `captureBeyondViewport`.
- `image()` caches by path: write each snapshot under a new name.
- Snapshot runs the page's scripts with network access, as a browser would.
- The mod runs `stat`, `node`, Chrome, `mkdir`, `rm`, `setsid` and `xdg-open`.

## Done when

- `herdr-app check mods/html-preview` and `npm test` pass.
- With herdr-file-tabs installed, clicking `index.html` in its Files panel opens a tab named after it in Rendered; clicking it again selects that tab; `.md` files still open in file-tabs' viewer.
- Snapshot shows the page with its CSS and the effect of its scripts; saving a change shows the new version within about 3 s, and only one snapshot file per tab is left in `data/html-preview`, none once the tab is closed.
- Source shows the highlighted file; Open in browser opens it in the default browser.
