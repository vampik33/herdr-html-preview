// Pure helpers for the mod and bin/snapshot.mjs, tested by tests/.

export const MOD = "html-preview";
export const MODES = ["rendered", "source", "snapshot"];

// Whether file-tabs routes `file` here: .html and .htm, any case.
export function isHtml(file) {
  return /\.html?$/i.test(file);
}

// The HTML TextView gets: no CSS, no scripts, so what they hold would show as text. Removes
// comments, <head>, and <script>/<style>/<template>/<noscript> with their content (to the end
// when unclosed), until nothing changes: a removal can't splice a new tag together. A closed
// <title> or <textarea> holds text, as in a browser, so nothing in it is removed.
const DROP = Object.fromEntries(["head", "script", "style", "template", "noscript"].map(tag =>
  [tag, new RegExp(`<${tag}(?=[\\t\\n\\f\\r />]|$)[^>]*>?[\\s\\S]*?(?:<\\/${tag}\\s*>|$)`, "iy")]));

// Skip complete tags as units so a tag-shaped string in a quoted attribute is not markup.
// A stray '<' outside quotes is not consumed: later passes may remove markup spliced there.
const TAG_START = /<\/?[a-z][^\t\n\f\r />"'<=]*(?=[\t\n\f\r />])/.source;
const tagAt = new RegExp(TAG_START, "iy");
const attrAt = /([\t\n\f\r /]+)|=?[^\t\n\f\r /<>=]+|=/y;
const assignAt = /[\t\n\f\r ]*=[\t\n\f\r ]*/y;
const unquotedAt = /[^\t\n\f\r <>]*/y;

function tagEnd(html, afterName) {
  let i = afterName;
  while (html[i] !== ">") {
    attrAt.lastIndex = i;
    const attr = attrAt.exec(html);
    if (!attr) return afterName;
    i = attrAt.lastIndex;
    if (attr[1]) continue; // Whitespace or slash, not an attribute name.
    assignAt.lastIndex = i;
    if (!assignAt.test(html)) continue;
    i = assignAt.lastIndex;
    const quote = html[i];
    if (quote === '"' || quote === "'") {
      const end = html.indexOf(quote, i + 1);
      if (end === -1) return afterName;
      i = end + 1;
    } else {
      // A quote after the first character is part of the unquoted value.
      unquotedAt.lastIndex = i;
      unquotedAt.test(html);
      i = unquotedAt.lastIndex;
    }
  }
  return i + 1;
}

// After `open` found the start of a block in `html`, moves it past the block's closing tag.
// A tag with no closing tag left is set to null in `ends`, so it isn't rescanned to the end.
function skipClosed(html, open, ends, tag, start) {
  tagAt.lastIndex = start;
  if (tagAt.test(html)) open.lastIndex = tagEnd(html, tagAt.lastIndex);
  const end = ends[tag];
  if (!end) return;
  end.lastIndex = open.lastIndex;
  if (end.test(html)) open.lastIndex = end.lastIndex;
  else ends[tag] = null;
}

function withoutComments(html) {
  // A comment opener inside a closed script/style/title/textarea block belongs to that block.
  const open = new RegExp(`(<!--)|<(script|style|title|textarea)(?=[\\t\\n\\f\\r />])|${TAG_START}`, "gi");
  const ends = {
    script: /<\/script\s*>/gi,
    style: /<\/style\s*>/gi,
    title: /<\/title\s*>/gi,
    textarea: /<\/textarea\s*>/gi,
  };
  let out = "", from = 0, match;
  while ((match = open.exec(html))) {
    if (match[2]) skipClosed(html, open, ends, match[2].toLowerCase(), match.index);
    else if (!match[1]) open.lastIndex = tagEnd(html, open.lastIndex);
    if (!match[1]) continue;
    out += html.slice(from, match.index);
    const end = html.indexOf("-->", open.lastIndex);
    if (end === -1) return out;
    open.lastIndex = from = end + 3;
  }
  return out + html.slice(from);
}

// Removes the DROP elements in page order, skipping a closed title or textarea whole.
function withoutHidden(html) {
  const open = new RegExp(`<(head|script|style|template|noscript|title|textarea)(?=[\\t\\n\\f\\r />]|$)|${TAG_START}`, "gi");
  const ends = { title: /<\/title\s*>/gi, textarea: /<\/textarea\s*>/gi };
  let out = "", from = 0, match;
  while ((match = open.exec(html))) {
    if (!match[1]) {
      open.lastIndex = tagEnd(html, open.lastIndex);
      continue;
    }
    const tag = match[1].toLowerCase();
    if (tag in ends) {
      skipClosed(html, open, ends, tag, match.index);
      continue;
    }
    const drop = DROP[tag];
    drop.lastIndex = match.index;
    drop.test(html); // Always matches: it ends at the closing tag or at the end.
    out += html.slice(from, match.index);
    open.lastIndex = from = drop.lastIndex;
  }
  return out + html.slice(from);
}

export function renderable(html) {
  let out = html, prev;
  do {
    prev = out;
    out = withoutHidden(withoutComments(out));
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
