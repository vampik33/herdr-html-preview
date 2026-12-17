import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { MOD, isHtml, renderable, snapshotPath, shownPath } from "../mods/html-preview/match.js";

test("isHtml: .html and .htm in any case, nothing else", () => {
  for (const f of ["/p/a.html", "/p/a.HTM", "/p/x.y.Html"]) assert.ok(isHtml(f), f);
  for (const f of ["/p/a.md", "/p/a.html.bak", "/p/html", "/p/a.xhtml5", "/p/a.htmlx"]) assert.ok(!isHtml(f), f);
});

test("renderable drops head, comments, scripts and styles, and keeps the body's markup", () => {
  const page = `<!doctype html><html><head><title>T</title><style>p{color:red}</style></head>
<body><!-- note --><h1>Hi</h1><script type="module">alert(1)</script><p>a &lt; b</p><STYLE>x</STYLE>
<template><b>t</b></template><noscript>ns</noscript><header>kept</header></body></html>`;
  const out = renderable(page);
  for (const gone of ["<title>", "p{color", "note", "alert", ">x<", "<b>t</b>", "ns"]) assert.ok(!out.includes(gone), gone);
  for (const kept of ["<h1>Hi</h1>", "<p>a &lt; b</p>", "<header>kept</header>"]) assert.ok(out.includes(kept), kept);
});

test("renderable drops an unclosed script or comment to the end", () => {
  assert.equal(renderable("<p>a</p><script>x = '<p>b</p>'"), "<p>a</p>");
  assert.equal(renderable("<p>a</p><!-- <p>b</p>"), "<p>a</p>");
});

test("renderable keeps page content after comment markers in scripts and styles", () => {
  const body = "<p>Body</p>";
  assert.equal(renderable('<script>const text = "<!--";</script>' + body), body);
  assert.equal(renderable('<style>p::before { content: "<!--"; }</style>' + body), body);
  assert.equal(renderable('<head><script>const text = "<!--";</script></head>' + body), body);
});

test("renderable keeps page content after comment markers in titles and textareas", () => {
  const body = "<p>Body</p>";
  assert.equal(renderable("<head><title>a <!-- b</title></head>" + body), body);
  assert.equal(renderable("<title>a <!-- b</title>" + body), "<title>a <!-- b</title>" + body);
  assert.equal(renderable("<textarea><!--</textarea>" + body), "<textarea><!--</textarea>" + body);
  assert.equal(renderable('<TEXTAREA rows="2"><!--</textarea >' + body), '<TEXTAREA rows="2"><!--</textarea >' + body);
});

test("renderable keeps hidden-element tags written inside a title or textarea", () => {
  const body = "<p>Body</p>";
  for (const inner of ["<script>", "<style>", "<head>", "<template>", "<noscript>", "<script>x</script>"]) {
    for (const tag of ["textarea", "title"]) {
      const html = `<${tag}>${inner}</${tag}>${body}`;
      assert.equal(renderable(html), html);
    }
  }
  assert.equal(renderable("<textarea>a</textarea><script>x</script>" + body), "<textarea>a</textarea>" + body);
  assert.equal(renderable("<p>a</p><textarea><script>x"), "<p>a</p><textarea>");
});

test("renderable does not let quoted tag examples hide real comments or page content", () => {
  const body = "<p>Body</p>";
  for (const [tag, quote] of [["textarea", '"'], ["title", "'"]]) {
    const div = `<div data-example=${quote}<${tag}>${quote}></div>`;
    assert.equal(renderable(div + `<!-- </${tag}><script> -->` + body), div + body);
    const text = `<${tag} data-example=${quote}</${tag}>${quote}><!-- <script></${tag}>`;
    assert.equal(renderable(text + body), text + body);
  }
});

test("renderable ignores apparent script and style tags in a real comment", () => {
  assert.equal(renderable("<!-- <script> <style> --><p>Body</p>"), "<p>Body</p>");
});

test("renderable keeps page content after a template with literal script markup in a textarea", () => {
  assert.equal(renderable("<template><textarea><script></textarea></template><p>Body</p>"), "<p>Body</p>");
});

test("renderable can't splice a new tag together from what it removes", () => {
  assert.equal(renderable("<scr<script></script>ipt>alert(1)</script>"), "");
  assert.equal(renderable("<sty<!-- -->le>p{}</style><p>x</p>"), "<p>x</p>");
});

test("renderable keeps custom elements whose names start like hidden tags", () => {
  for (const tag of ["head-banner", "style-picker", "script-example", "template-card", "noscript-info"]) {
    const html = `<${tag}>Example</${tag}><p>Body</p>`;
    assert.equal(renderable(html), html);
  }
  assert.equal(renderable("<p>Body</p><head"), "<p>Body</p>");
});

// Pieces that make up nasty markup: tag fragments, case changes, unclosed and nested tags.
const piece = fc.constantFrom("<", ">", "/", "!", "--", "<!--", "-->", "script", "SCRIPT", "style", "head", "template",
  "noscript", "<script>", "</script>", "<style>", "</style >", "<head>", "</head>", "<p>", "</p>", "<header>", "<title>", "</title>", "<textarea>", "</textarea>", " ", "a", "\n", "=\"x\"");
const markup = fc.array(fc.oneof(piece, fc.string()), { maxLength: 30 }).map(a => a.join(""));
const hidden = /<(script|style|template|noscript|head)(?=[\t\n\f\r />]|$)|<!--/i;
// A closed title or textarea holds text only, as in a browser: nothing in it opens an element or a comment.
const textOnly = /<(title|textarea)(?=[\t\n\f\r />])[\s\S]*?<\/\1\s*>/gi;

test("property: renderable's output opens no hidden element and no comment", () => {
  fc.assert(fc.property(markup, html => !hidden.test(renderable(html).replace(textOnly, ""))), { numRuns: 5000 });
});

// renderable before title and textarea were kept: the oracle for markup that has neither.
const OLD_DROP = [
  /<head(?=[\t\n\f\r />]|$)[^>]*>?[\s\S]*?(?:<\/head\s*>|$)/gi,
  /<(script|style|template|noscript)(?=[\t\n\f\r />]|$)[^>]*>?[\s\S]*?(?:<\/\1\s*>|$)/gi,
];

function oldWithoutComments(html) {
  // A comment opener inside a closed script/style block belongs to that block.
  const open = /<!--|<(script|style)(?=[\t\n\f\r />])/gi;
  const ends = { script: /<\/script\s*>/gi, style: /<\/style\s*>/gi };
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

function oldRenderable(html) {
  let out = html, prev;
  do {
    prev = out;
    out = oldWithoutComments(out);
    for (const re of OLD_DROP) out = out.replace(re, "");
  } while (out !== prev);
  return out;
}

test("property: without a title or textarea, renderable matches the old implementation", () => {
  const plain = markup.filter(html => !/<(title|textarea)/i.test(html));
  fc.assert(fc.property(plain, html => renderable(html) === oldRenderable(html)), { numRuns: 5000 });
});

test("property: renderable is idempotent", () => {
  fc.assert(fc.property(markup, html => renderable(renderable(html)) === renderable(html)), { numRuns: 5000 });
});

test("property: renderable leaves text with no '<' alone, and never adds anything", () => {
  fc.assert(fc.property(fc.string().map(s => s.replaceAll("<", "")), s => renderable(s) === s));
  fc.assert(fc.property(markup, html => renderable(html).length <= html.length));
});

test("snapshots live in the app's data folder, a new file each time", () => {
  assert.equal(snapshotPath("ab12", 3), `data/${MOD}/snapshot-ab12-3.png`);
  assert.notEqual(snapshotPath("ab12", 1), snapshotPath("ab12", 2));
});

test("shownPath: ~/ under the home folder, else as is", () => {
  assert.equal(shownPath("/home/u/site/index.html", "/home/u"), "~/site/index.html");
  assert.equal(shownPath("/home/u/site/index.html", "/home/u/"), "~/site/index.html");
  assert.equal(shownPath("/home/uv/a.html", "/home/u"), "/home/uv/a.html");
  assert.equal(shownPath("/home/u/a.html", null), "/home/u/a.html");
});
