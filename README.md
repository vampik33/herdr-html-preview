# herdr-html-preview

A [Herdr](https://herdr.dev) app mod: `.html` and `.htm` files open in a
preview tab of their own, the way Markdown opens rendered. It works with
[herdr-file-tabs](https://github.com/vampik33/herdr-file-tabs): clicking an
HTML file in its Files panel, or Ctrl+clicking an HTML path in terminal text,
opens this tab instead of the code viewer.

![HTML preview](preview.png)

The tab's header has three views and a button:

- **Rendered** (the default): the page as Herdr's own text view draws it:
  headings, paragraphs, lists, tables, links, emphasis. Herdr has no web
  view, so there's **no CSS and no JavaScript** here. `<head>`, `<style>`,
  `<script>`, `<template>`, `<noscript>` and comments are dropped rather
  than shown as text.
- **Source**: the file as highlighted, read-only HTML.
- **Snapshot**: the page as headless Chrome draws it, with its CSS, scripts,
  fonts and relative files (`site.css`, `img/logo.png`), as an image
  1280 px wide and as tall as the page (up to 16,000 px). It's a picture:
  you can scroll it, but not click links or select text.
- **Open in browser**: the file in your default browser, through `xdg-open`.

Every view follows the file: it's checked every 2 s and reloaded when it
changes on disk. In Snapshot the page is drawn again then (about a second).

## Requirements

- Herdr app 0.1.16 (the version it's tested with), on Linux.
- [herdr-file-tabs](https://github.com/vampik33/herdr-file-tabs) with HTML
  routing (opens this mod for `.html` / `.htm` when it's installed).
- For Snapshot: Node.js 22 or later and Google Chrome or Chromium
  (`google-chrome`, `google-chrome-stable`, `chromium` or
  `chromium-browser`) on Herdr's `PATH`.
- `xdg-utils` and `setsid` (util-linux) for Open in browser.

## Install

```sh
cp -r mods/html-preview ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/html-preview
```

No layout change: herdr-file-tabs finds the mod at
`~/.config/herdr-app/mods/html-preview` and opens HTML files in it.

To open a file without the Files panel:

```sh
herdr-app do tab.new '{"mod":"html-preview","name":"index.html","props":{"file":"/abs/path/index.html"}}'
```

## Uninstall

Delete `~/.config/herdr-app/mods/html-preview` (and
`~/.config/herdr-app/data/html-preview`, where snapshots are kept while a
tab is open). HTML files open in herdr-file-tabs' code viewer again.

## Limits

- Rendered isn't a browser: no CSS, no scripts, no layout beyond what text
  needs. Use Snapshot or Open in browser for how the page really looks.
- Snapshot is 1280 CSS px wide whatever the pane's width: a narrower pane
  scrolls sideways. Pages taller than 16,000 px are cut, and the tab says so.
- Snapshot runs the page's scripts in headless Chrome, with network access,
  like opening it in a browser. Preview only files you'd open there.
- In a space on another machine, Rendered and Source read the file there;
  Snapshot and Open in browser are hidden.
- Files over 400 KB are shown truncated.

## Tests

```sh
npm install
npm test
```

The snapshot tests run the real headless Chrome and are skipped when there's
none on `PATH`.

## License

MIT
