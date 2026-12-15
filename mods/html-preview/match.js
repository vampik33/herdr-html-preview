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
  /<head(?=[\t\n\f\r />]|$)[^>]*>?[\s\S]*?(?:<\/head\s*>|$)/gi,
  /<(script|style|template|noscript)(?=[\t\n\f\r />]|$)[^>]*>?[\s\S]*?(?:<\/\1\s*>|$)/gi,
];

function withoutComments(html) {
  // A comment opener inside a closed script/style/title/textarea block belongs to that block.
  const open = /<!--|<(script|style|title|textarea)(?=[\t\n\f\r />])/gi;
  const ends = {
    script: /<\/script\s*>/gi,
    style: /<\/style\s*>/gi,
    title: /<\/title\s*>/gi,
    textarea: /<\/textarea\s*>/gi,
  };
  let out = "", from = 0, match;
  while ((match = open.exec(html))) {
    if (match[1]) {
      const tag = match[1].toLowerCase(), end = ends[tag];
      if (end) {
        end.lastIndex = open.lastIndex;
        if (end.test(html)) open.lastIndex = end.lastIndex;
        else ends[tag] = null; // No more closing tags of this kind; don't rescan to EOF.
      }
      continue;
    }
    out += html.slice(from, match.index);
    const end = html.indexOf("-->", open.lastIndex);
    if (end === -1) return out;
    open.lastIndex = from = end + 3;
  }
  return out + html.slice(from);
}

export function renderable(html) {
  let out = html, prev;
  do {
    prev = out;
    out = withoutComments(out);
    for (const re of DROP) out = out.replace(re, "");
  } while (out !== prev);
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
