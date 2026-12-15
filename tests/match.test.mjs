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
const hidden = /<(script|style|template|noscript|head)(?=[\t\n\f\r />]|$)/i;
// A closed title or textarea holds text only, as in a browser: a "<!--" in it opens nothing.
const textOnly = /<(title|textarea)(?=[\t\n\f\r />])[\s\S]*?<\/\1\s*>/gi;

test("property: renderable's output opens no hidden element and no comment", () => {
  fc.assert(fc.property(markup, html => {
    const out = renderable(html);
    return !hidden.test(out) && !out.replace(textOnly, "").includes("<!--");
  }), { numRuns: 5000 });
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
