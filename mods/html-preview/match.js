// Pure helpers for the mod and bin/snapshot.mjs, tested by tests/.

export const MOD = "html-preview";
export const MODES = ["rendered", "source", "snapshot"];

// Whether file-tabs routes `file` here: .html and .htm, any case.
export function isHtml(file) {
  return /\.html?$/i.test(file);
}

// The HTML TextView gets: no CSS, no scripts, so what they hold would show as text. Removes
// comments, <head>, and <script>/<style>/<template>/<noscript> with their content (to the end
// when unclosed), until nothing changes: a removal can't splice a new tag together.
const DROP = [
  /<!--[\s\S]*?(?:-->|$)/g,
  /<head(?=[\t\n\f\r />]|$)[^>]*>?[\s\S]*?(?:<\/head\s*>|$)/gi,
  /<(script|style|template|noscript)(?=[\t\n\f\r />]|$)[^>]*>?[\s\S]*?(?:<\/\1\s*>|$)/gi,
];
export function renderable(html) {
  let out = html, prev;
  do { prev = out; for (const re of DROP) out = out.replace(re, ""); } while (out !== prev);
  return out;
}

// A snapshot's file, relative to the app's folder (image() resolves paths there).
export function snapshotPath(id, n) {
  return `data/${MOD}/snapshot-${id}-${n}.png`;
}

// The tab header's path: ~/ for the home folder.
export function shownPath(file, home) {
  const base = home ? home.replace(/\/+$/, "") + "/" : null;
  return base && file.startsWith(base) ? `~/${file.slice(base.length)}` : file;
}
