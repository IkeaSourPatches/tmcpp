// Run the VS Code entry point with a fake editor, clock and paired tab. No GUI or network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import { compile } from "../src/compile.js";
import { resolveImports } from "../src/imports.js";
import { createPreview } from "../vscode/src/preview.js";

const extension = compileFunction(readFileSync(new URL("../vscode/src/extension.js", import.meta.url), "utf8"),
  ["require", "module", "setTimeout", "clearTimeout", "setInterval", "clearInterval"]);
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const doc = (path, text = "y = x") => ({
  languageId: "tmcpp", version: 1, uri: { scheme: "file", fsPath: path, toString: () => path },
  getText() { return this.text; }, text,
});
const settle = () => new Promise((resolve) => setImmediate(resolve));

function host() {
  const commands = {}, listeners = [], timers = new Map(), events = {}, warnings = [], panels = [], requests = [], diagnosed = [];
  const tab = {
    client: {}, connected: true, start() {}, stop() { this.connected = false; },
    live: () => ({ ok: true }), screenshot: () => ({ png }),
    request(op, data) { requests.push({ op, data }); return this[op](data); },
  };
  const window = {
    createStatusBarItem: () => ({ show() {}, hide() {} }),
    showInformationMessage() {}, showWarningMessage: (warning) => warnings.push(warning),
    onDidChangeActiveTextEditor: (fn) => { events.active = fn; },
    createWebviewPanel(type, title, column, options) {
      const panel = {
        type, options, webview: {}, visible: true,
        reveal() { this.visible = true; },
        onDidDispose(fn) { this.dispose = () => { this.closed = true; fn(); }; },
      };
      panels.push(panel);
      return panel;
    },
  };
  const vscode = {
    window, ViewColumn: { Beside: 2 }, StatusBarAlignment: { Right: 1 },
    commands: { registerCommand: (id, fn) => { commands[id] = fn; } },
    workspace: {
      textDocuments: [], onDidOpenTextDocument: (fn) => { events.open = fn; },
      onDidCloseTextDocument: (fn) => { events.close = fn; },
      onDidChangeTextDocument: (fn) => listeners.push(fn),
    },
    languages: new Proxy({
      createDiagnosticCollection: () => ({ set: (uri) => diagnosed.push(uri), delete() {} }),
    }, { get: (obj, key) => obj[key] ?? (() => {}) }),
  };
  const modules = {
    vscode, "./preview.js": { createPreview }, "../../src/compile.js": { compile }, "../../src/language.js": {},
    "../../src/imports.js": { resolveImports }, "../../src/load-node.js": { loadNode: (id) => tab.load(id) },
    "../../src/link.js": { Link: class { constructor() { return tab; } }, pairing: () => ({ port: 1234 }) },
  };
  const module = {}, schedule = (fn, ms) => { timers.set(fn, ms); return fn; }, cancel = (fn) => timers.delete(fn);
  extension((name) => modules[name], module, schedule, cancel, schedule, cancel);
  module.exports.activate({ subscriptions: [] });
  return {
    tab, warnings, panels, requests, diagnosed, events, timers,
    link: commands["tmcpp.linkDesmos"], preview: commands["tmcpp.previewDesmos"],
    async select(document) { events.active(window.activeTextEditor = { document }); await settle(); },
    change(document) { document.version++; for (const fn of listeners) fn({ document }); },
    async tick(ms) {
      for (const [fn, delay] of timers) if (delay === ms) { timers.delete(fn); fn(); }
      await settle();
    },
  };
}

test("VS Code preview: opt in, reuse a script-free panel and refresh only while visible", async () => {
  const h = host();
  await h.preview();
  assert.match(h.warnings[0], /Link to Desmos/);
  assert.equal(h.panels.length, 0);
  await h.link();
  const file = doc("/main.tmcpp");
  await h.select(file);
  assert.deepEqual(h.requests.map((r) => r.op), ["live"]);
  await h.preview();
  const [panel] = h.panels;
  assert.deepEqual(panel.options, { enableScripts: false, localResourceRoots: [] });
  assert.match(panel.webview.html, /default-src 'none'; img-src data:/);
  assert.ok(panel.webview.html.includes(png));
  file.text = "y = 2x";
  h.change(file);
  await h.tick(500);
  panel.visible = false;
  await h.select(doc("/other.tmcpp"));
  await h.preview();
  assert.equal(h.panels.length, 1);
  assert.deepEqual(h.requests.map((r) => r.op), ["live", "screenshot", "live", "screenshot", "live", "screenshot"]);
  await h.link();
  assert.equal(panel.closed, true);
});

test("VS Code preview: ignore stale screenshots, reject malformed data and handle closing mid-request", async () => {
  const h = host();
  await h.link();
  let finish;
  h.tab.screenshot = () => new Promise((resolve) => { finish = resolve; });
  const pending = h.preview();
  h.tab.screenshot = () => ({ png: png + '"><script>' });
  await h.preview();
  const [panel] = h.panels;
  assert.match(panel.webview.html, /Couldn’t load/);
  assert.doesNotMatch(panel.webview.html, /<script|<img/);
  finish({ png });
  await pending;
  assert.doesNotMatch(panel.webview.html, /<img/);
  h.tab.screenshot = () => new Promise((resolve) => { finish = resolve; });
  const closing = h.preview();
  panel.dispose();
  finish({ png });
  await closing;
  assert.doesNotMatch(panel.webview.html, /<img/);
});

test("VS Code live: resolve identical text relative to each file and retry a rejected edit", async () => {
  const h = host();
  await h.link();
  await h.preview();
  const source = 'import "./lib.tmcpp"\ny = k*x';
  h.tab.load = (id) => id === "/a/lib.tmcpp" ? "k = 2" : "k = 3";
  const first = doc("/a/main.tmcpp", source), second = doc("/b/main.tmcpp", source);
  await h.select(first);
  await h.select(first);
  h.tab.live = () => ({ ok: false });
  await h.select(second);
  h.tab.live = () => ({ ok: true });
  await h.select(second);
  assert.deepEqual(h.requests.map((r) => r.op), ["screenshot", "live", "screenshot", "live", "live", "screenshot"]);
  assert.equal(h.requests[1].data.libraries["/a/lib.tmcpp"], "k = 2");
  assert.equal(h.requests[4].data.libraries["/b/lib.tmcpp"], "k = 3");
  second.isClosed = true;
  h.events.close(second);
  h.tab.load = () => "k = 4";
  await h.select(doc("/b/main.tmcpp", source));
  assert.equal(h.requests[6].data.libraries["/b/lib.tmcpp"], "k = 4");
});

test("VS Code live: failed compiles and late replies from a previous edit never request a screenshot", async () => {
  const h = host();
  await h.link();
  await h.preview();
  await h.select(doc("/broken.tmcpp", "k = 3\nk = 4"));
  let finish;
  h.tab.live = () => new Promise((resolve) => { finish = resolve; });
  await h.select(doc("/slow.tmcpp"));
  h.tab.live = () => ({ ok: true });
  await h.select(doc("/new.tmcpp"));
  finish({ ok: true });
  await settle();
  assert.deepEqual(h.requests.map((r) => r.op), ["screenshot", "live", "live", "screenshot"]);
});

test("VS Code: switching files cancels pending edits and closing drops stale diagnostics", async () => {
  const h = host();
  await h.link();
  let resolve;
  const loading = new Promise((done) => { resolve = done; });
  h.tab.load = () => loading;
  const slow = doc("/slow.tmcpp", 'import "./lib.tmcpp"\ny = k*x');
  const check = h.events.open(slow);
  await h.select(slow);
  h.change(slow);
  await h.select(doc("/current.tmcpp"));
  slow.isClosed = true;
  h.events.close(slow);
  resolve("k = 2");
  await check;
  await settle();
  assert.deepEqual(h.diagnosed, []);
  assert.deepEqual(h.requests.map((r) => r.data.from), ["/current.tmcpp"]);
  assert.equal(h.timers.size, 1); // only the link status poll
});
