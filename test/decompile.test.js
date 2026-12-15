import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConfig, textToRaw } from "../src/tmc-core.js";
import { compile } from "../src/compile.js";
import { assignIds, buildMeta, metaItem } from "../src/meta.js";
import { decompile } from "../src/decompile.js";
import { latexToTmc } from "../src/latex.js";

// What Desmos does on load (measured in live Desmos): drop false/empty defaults.
function desmosLoad(state) {
  for (const e of state.expressions.list) {
    for (const k of ["secret", "hidden", "displayEvaluationAsFraction", "suppressTextOutline", "interactiveLabel"]) if (e[k] === false) delete e[k];
    for (const k of ["regressionParameters", "vizProps"]) if (e[k] && !Object.keys(e[k]).length) delete e[k];
    if (e.slider) {
      delete e.slider.playDirection;
      if (e.slider.hardMin === false && e.slider.hardMax === false && e.slider.min === undefined) delete e.slider;
    }
  }
  return state;
}

/** Compile like the extension does and return the graph state Desmos would hold, plus a LaTeX->text stub. */
function graph(src, options = {}) {
  const r = compile(src, options);
  assert.deepEqual(r.errors, []);
  const [{ diagnostics }, state] = textToRaw(buildConfig({}), r.tmc);
  assert.deepEqual(diagnostics, []);
  assert.ok(assignIds(state, r.items));
  desmosLoad(state);
  state.expressions.list.unshift(metaItem(buildMeta(r, state.expressions.list, state.expressions.ticker)));
  const latexToText = latexToTmc;
  return { state, latexToText, item: (latex) => state.expressions.list.find((e) => e.latex === latex) };
}

const SRC = `color sea #2d70b3
class curve { #c74440 dashed width 3 }

"A note"

folder "Controls" collapsed {
  // the amplitude
  a = 2  [0 : 5 : 0.1]
}

y = a sin(x)  .curve
y = cos(x)  #sea width 4   // the second curve
(0, a)  #green point 9 label "top" above
`;

test("an untouched graph comes back as written", () => {
  const { state, latexToText } = graph(SRC);
  const { source, fromMeta, warnings } = decompile(state, { latexToText });
  assert.ok(fromMeta);
  assert.deepEqual(warnings, []);
  for (const line of ["color sea #2d70b3", "class curve { #c74440 dashed width 3 }", '"A note"',
    'folder "Controls" collapsed {', "  // the amplitude", "  a = 2  [0 : 5 : 0.1]",
    "y = a sin(x)  .curve", "y = cos(x)  #sea width 4", '(0, a)  #green point 9 label "top" above']) {
    assert.ok(source.split("\n").includes(line), `missing line: ${line}\n---\n${source}`);
  }
  assert.match(source, /\/\/ the second curve\ny = cos\(x\)/);
});

test("the rebuilt source compiles to the same graph", () => {
  const { state, latexToText } = graph(SRC);
  const { source } = decompile(state, { latexToText });
  const strip = (t) => t.split("\n").filter((l) => !l.startsWith("settings")).join("\n");
  assert.equal(strip(compile(source).tmc), strip(compile(SRC).tmc));
});

test("restyled in Desmos: classes stay, only the change is inline", () => {
  const { state, latexToText, item } = graph(SRC);
  item("y=a\\cdot \\operatorname{sin}\\left(x\\right)").lineWidth = "5";
  assert.match(decompile(state, { latexToText }).source, /^y = a sin\(x\)  \.curve width 5$/m);
});

test("a class property reset to the Desmos default comes back as that default", () => {
  const { state, latexToText, item } = graph(SRC);
  delete item("y=a\\cdot \\operatorname{sin}\\left(x\\right)").lineStyle; // dashed -> solid
  assert.match(decompile(state, { latexToText }).source, /^y = a sin\(x\)  \.curve solid$/m);
});

test("a recoloured line uses the palette name when there is one", () => {
  const { state, latexToText, item } = graph(SRC);
  item("y=a\\cdot \\operatorname{sin}\\left(x\\right)").color = "#2d70b3";
  assert.match(decompile(state, { latexToText }).source, /^y = a sin\(x\)  \.curve #sea$/m);
});

test("math edited in Desmos is converted; its style survives", () => {
  const { state, latexToText, item } = graph(SRC);
  item("y=\\operatorname{cos}\\left(x\\right)").latex = "y=\\operatorname{cos}\\left(2\\cdot x\\right)";
  assert.match(decompile(state, { latexToText }).source, /^y = cos\(2 \* x\)  #sea width 4$/m);
});

test("slider bounds changed in Desmos are regenerated", () => {
  const { state, latexToText, item } = graph(SRC);
  Object.assign(item("a=2").slider, { max: "10", step: "" });
  assert.match(decompile(state, { latexToText }).source, /^  a = 2  \[0 : 10\]$/m);
});

test("items added in the Desmos UI come back without their automatic colour", () => {
  const { state, latexToText } = graph(SRC);
  state.expressions.list.push({ id: "77", type: "expression", latex: "y=x^{2}", color: "#388c46" });
  const { source } = decompile(state, { latexToText });
  assert.match(source, /^y = x\^2$/m);
});

test("comments of deleted items are kept at the end", () => {
  const { state, latexToText } = graph(SRC);
  state.expressions.list = state.expressions.list.filter((e) => e.latex !== "y=\\operatorname{cos}\\left(x\\right)");
  const { source } = decompile(state, { latexToText });
  assert.match(source, /orphaned comments[^\n]*\n\/\/ the second curve/);
});

test("a graph without TMC++ metadata still decompiles", () => {
  const state = { version: 9, graph: { viewport: { xmin: -5, xmax: 5, ymin: -3, ymax: 3 }, showGrid: false },
    expressions: { list: [{ id: "1", type: "expression", latex: "y=x", color: "#c74440", lineStyle: "DASHED" }] } };
  const { source, fromMeta } = decompile(state, { latexToText: (l) => l.replace("=", " = ") });
  assert.equal(fromMeta, false);
  assert.match(source, /^settings x \[-5 : 5\] y \[-3 : 3\] no-grid$/m);
  assert.match(source, /^y = x  \. dashed$/m);
});

import { readFileSync, readdirSync } from "node:fs";
// Libraries the examples import, by the id they resolve to.
const exampleLibs = Object.fromEntries(readdirSync("examples/lib").map((f) => [`examples/lib/${f}`, readFileSync(`examples/lib/${f}`, "utf8")]));
for (const f of readdirSync("examples").filter((f) => f.endsWith(".tmcpp"))) {
  test(`round trip: examples/${f} decompiles to source that compiles identically`, () => {
    const src = readFileSync(`examples/${f}`, "utf8");
    const options = { libraries: exampleLibs, from: `examples/${f}` };
    const { state, latexToText } = graph(src, options);
    const { source, warnings } = decompile(state, { latexToText });
    assert.deepEqual(warnings, []);
    // Desmos keeps one ticker per graph, so its position in the file doesn't matter: compare it last.
    const strip = (t) => {
      const ls = t.split("\n").filter((l) => !l.startsWith("settings"));
      return [...ls.filter((l) => !l.startsWith("ticker")), ...ls.filter((l) => l.startsWith("ticker"))].join("\n");
    };
    const again = compile(source, options);
    assert.deepEqual(again.errors, []);
    assert.equal(strip(again.tmc), strip(compile(src, options).tmc));
  });
}

test("empty rows in the Desmos list are skipped", () => {
  const state = { version: 11, graph: {}, expressions: { list: [
    { id: "1", type: "expression", latex: "y=x" },
    { id: "2", type: "expression", latex: "", color: "#000000", lineStyle: "SOLID" },
    { id: "3", type: "expression", color: "#2d70b3" },
  ] } };
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.equal(source.trim(), "y = x");
});

test("old slider settings on non-sliders are ignored", () => {
  const state = { version: 11, graph: {}, expressions: { list: [
    { id: "1", type: "expression", latex: "R_{1}=h\\to5", slider: { hardMin: true, hardMax: true, min: "0", max: "5", step: "0.5" } },
    { id: "2", type: "expression", latex: "C=0", slider: { hardMin: true, hardMax: true, min: "0", max: "1" } },
  ] } };
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.match(source, /^R_1 = h -> 5$/m);
  assert.match(source, /^C = 0  \[0 : 1\]$/m);
});

test("hand-made graphs recover unambiguous names throughout math and styles", () => {
  const { state } = graph(`l_ist = [1, 2]
s_core = l_ist[1]
P_1 = (s_core, 0) . #purple point 9 click(s_core -> s_core + 1) label "s_core \${s_core}"
a_0 = 2
x_{kbd} = 3
y = s_core + a_0 + x_{kbd} . #blue width 5
s_in = 3`);
  state.expressions.list.shift();
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^list = \[1, 2\]/m);
  assert.match(source, /^score = list\[1\]/m);
  assert.match(source, /^P_1 = \(score, 0\)/m);
  assert.match(source, /click\(score -> score \+ 1\)/);
  assert.ok(source.includes('label "s_core ${score}"'));
  assert.match(source, /^y = score \+ a_0 \+ x_\{kbd\}/m);
  assert.match(source, /^s_in = 3/m); // sin is a built-in
  assert.deepEqual(graph(source).state.expressions.list.slice(1), state.expressions.list);
});

test("hand-made graphs avoid a clashing name or a spelling that changes the program", () => {
  const { state } = graph("s_core = 2\nf(score) = s_core + score\nl_ist = [1, 2]");
  state.expressions.list.shift();
  // A converter can return a plain name in another scope. Joining both would shadow it.
  const { source } = decompile(state, { latexToText: (latex) => latex.startsWith("f")
    ? "f(score) = s_core + score" : latexToTmc(latex) });
  assert.match(source, /^s_core = 2/m);
  assert.match(source, /^list = /m);
  assert.deepEqual(graph(source).state.expressions.list.slice(1), state.expressions.list);

  const keyword = graph("t_icker = 1").state;
  keyword.expressions.list.shift();
  const rebuilt = rebuild(keyword).source;
  assert.match(rebuilt, /^t_icker = 1/m);
  assert.deepEqual(graph(rebuilt).state.expressions.list.slice(1), keyword.expressions.list);
});

test("hand-made colours are omitted only when recompiling the whole file reproduces them", () => {
  const { state } = graph(`a = 1 [0 : 3] . #red
folder "Lines" {
  y = x . #blue dashed width 3
  y = 2x . #green
  y = 3x . #purple
  y = 4x . #black dotted
  y = 5x . #black
}
y = 6x . #123456
y = 7x . #red
c_1 = rgb(12, 42, 70)
y = 8x . #(c_1)`);
  state.expressions.list.shift();
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^a = 1  \[0 : 3\]$/m);
  assert.match(source, /^  y = x  \. dashed width 3 opacity 0\.9$/m);
  assert.match(source, /^  y = 2 \* x$/m);
  assert.match(source, /^  y = 3 \* x  \. #purple$/m);
  assert.match(source, /^  y = 4 \* x  \. dotted opacity 0\.9$/m);
  assert.match(source, /^  y = 5 \* x  \. #black$/m);
  assert.match(source, /#123456/);
  assert.match(source, /^y = 7 \* x$/m);
  assert.match(source, /#\(c_1\)/);
  assert.deepEqual(graph(source).state.expressions.list.slice(1), state.expressions.list);
});

test("colour recovery compares the green stored after the calculator loads Text Mode output", () => {
  const config = buildConfig({});
  const rows = (src) => {
    const r = compile(src);
    assert.deepEqual(r.errors, []);
    const [{ diagnostics }, state] = textToRaw(config, r.tmc);
    assert.deepEqual(diagnostics, []);
    for (const row of state.expressions.list) if (row.color === "#348543") row.color = "#388c46";
    return desmosLoad(state);
  };
  const state = rows("y = x\ny = 2x\ny = 3x\ny = 4x . #green");
  const { source } = decompile(state, { latexToText: latexToTmc, config });
  assert.match(source, /^y = 3 \* x$/m);
  assert.match(source, /^y = 4 \* x  \. #green$/m);
  assert.deepEqual(rows(source).expressions.list, state.expressions.list);
});

test("hand-made graphs keep variable colours and non-default colours", () => {
  const state = { version: 11, graph: {}, expressions: { list: [
    { id: "1", type: "expression", latex: "c_{1}=\\operatorname{rgb}\\left(100,136,234\\right)" },
    { id: "2", type: "expression", latex: "\\operatorname{polygon}\\left(x_{4},y_{4}\\right)", color: "#c74440", colorLatex: "c_{1}", fill: true, fillOpacity: "1" },
    { id: "3", type: "expression", latex: "\\operatorname{polygon}\\left(x_{5},y_{5}\\right)", color: "#c74440", fill: true, fillOpacity: "0.8" },
    { id: "4", type: "expression", latex: "y=x", color: "#2d70b3" },
  ] } };
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.match(source, /^polygon\(x_4, y_4\)  \. #\(c_1\) fill 1$/m);
  assert.match(source, /^polygon\(x_5, y_5\)  \. #red fill 0\.8$/m);
  assert.match(source, /^y = x$/m);
  // ...and the rebuilt source compiles back to the same colours
  const r = compile(source, { defaultSettings: {}, watermark: false });
  assert.match(r.tmc, /polygon\(x_4, y_4\) @\{ color: c_1, fill: 1 \}/);
});

test("click actions survive decompiling (game buttons)", () => {
  const state = { version: 11, graph: {}, expressions: { list: [
    { id: "1", type: "expression", latex: "\\operatorname{polygon}\\left(x_{4},y_{4}\\right)", color: "#c74440", colorLatex: "c_{1}",
      clickableInfo: { enabled: true, description: "", latex: "s\\to 1.75" } },
    { id: "2", type: "expression", latex: "\\operatorname{polygon}\\left(x_{2},y_{2}\\right)", color: "#2d70b3", hidden: true,
      clickableInfo: { enabled: true, description: "Up", latex: "U\\left(1\\right)" } },
    { id: "3", type: "expression", latex: "\\operatorname{polygon}\\left(x_{3},y_{3}\\right)", color: "#2d70b3",
      clickableInfo: { enabled: true, description: "", latex: "\\left(a\\to 1,b\\to 2\\right)" } },
  ] } };
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.match(source, /^polygon\(x_4, y_4\)  \. #\(c_1\) click\(s -> 1\.75\)$/m);
  assert.match(source, /^polygon\(x_2, y_2\)  \. #blue hidden click\(U\(1\)\) click-label "Up"$/m);
  assert.match(source, /^polygon\(x_3, y_3\)  \. #blue click\(a -> 1, b -> 2\)$/m);
  const r = compile(source, { defaultSettings: {}, watermark: false });
  assert.deepEqual(r.errors, []);
  const [{ diagnostics }, back] = textToRaw(buildConfig({}), r.tmc);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(back.expressions.list.map((e) => e.clickableInfo?.latex),
    ["s\\to 1.75", "U\\left(1\\right)", "\\left(a\\to 1,b\\to 2\\right)"]);
});

test("a table inside a folder converts without its folder id; a failing item is skipped, not fatal", () => {
  const seen = [];
  const state = { version: 11, graph: {}, expressions: { list: [
    { type: "folder", id: "f", title: "F" },
    { type: "table", id: "t", folderId: "f", columns: [] },
    { type: "image", id: "i", folderId: "f" },
  ] } };
  const itemToTmc = (item) => {
    seen.push(item.folderId);
    if (item.type === "image") throw new Error("nope");
    return "table {\n}";
  };
  const { source, warnings } = decompile(state, { latexToText: (l) => l, itemToTmc });
  assert.deepEqual(seen, [undefined, undefined]);
  assert.match(source, /folder "F" \{\n  table \{\n  \}\n  \/\/ \(left out: image i, which couldn't be converted\)\n\}/);
  assert.match(warnings.join(" "), /couldn't convert image i/);
});

test("style values keep word spaces by bracketing, instead of gluing words together", async () => {
  const { oneToken } = await import("../src/decompile.js");
  assert.equal(oneToken("0.5 * sqrt(x)"), "0.5*sqrt(x)");
  assert.equal(oneToken("a pi"), "(a pi)");
  assert.equal(oneToken("x for i = [1...3]"), "(x for i=[1...3])");
});

test("a slider with only a max, and a parametric's t range, survive From graph", () => {
  const state = { version: 11, graph: { degreeMode: true }, expressions: { list: [
    { type: "expression", id: "1", latex: "a_{nim}=56.595", color: "#388c46",
      slider: { hardMax: true, max: "3532.91", loopMode: "PLAY_INDEFINITELY" } },
    { type: "expression", id: "2", latex: "\\left(\\cos t,\\sin t\\right)", color: "#000000",
      parametricDomain: { min: "", max: "360" } }, // Desmos writes an untouched min as ""
  ] } };
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.match(source, /^anim = 56\.595  \[ : 3532\.91\] \. forever/m);
  assert.match(source, /domain: @\{ t: @\{ min: 0, max: 360 \} \}/);
  const r = compile(source, { defaultSettings: {}, watermark: false });
  assert.deepEqual(r.errors, []);
  assert.match(r.tmc, /slider: @\{ max: 3532\.91/);
  assert.match(r.tmc, /loopMode: "PLAY_INDEFINITELY"/);
  assert.match(r.tmc, /domain: @\{ t: @\{ min: 0, max: 360 \} \}/);
  const [{ diagnostics }, st] = textToRaw(buildConfig({}), r.tmc);
  assert.deepEqual(diagnostics.map((d) => d.message), []);
  assert.deepEqual(st.expressions.list[1].parametricDomain, { min: "0", max: "360" });
});

// ---------- M8: components, if blocks and imports come back as written ----------
const M8 = `color steel #6b7b8c
// a spring between two points
component Spring(A, B) {
  d = B - A . hidden
  A + t * d  #steel
}

m = 1
new Spring((0, 0), (4, 1)) as s1   // the first
new Spring((0, 2), (3, 3)) as s2
if m = 1 {
  y = x^2 . #red
  P = (2, 4)
} else {
  y = -x . #red
}
z = s1.d.x + 1`;
const rebuild = (state) => decompile(state, { latexToText: latexToTmc });

test("M8: intact instances, if blocks and definitions come back as written", () => {
  const { state } = graph(M8);
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^\/\/ a spring between two points\ncomponent Spring\(A, B\) \{\n  d = B - A \. hidden\n  A \+ t \* d  #steel\n\}/m);
  assert.match(source, /^new Spring\(\(0, 0\), \(4, 1\)\) as s1   \/\/ the first$/m);
  assert.match(source, /^new Spring\(\(0, 2\), \(3, 3\)\) as s2$/m);
  assert.match(source, /^if m = 1 \{\n  y = x\^2 \. #red\n  P = \(2, 4\)\n\} else \{\n  y = -x \. #red\n\}$/m);
  assert.match(source, /^z = s1\.d\.x \+ 1$/m);           // members as written, not d_s1
  assert.doesNotMatch(source, /folder "s1"|d_s1|\{m = 1:/);
  const same = (a, b) => assert.equal(compile(a, { watermark: false }).tmc, compile(b, { watermark: false }).tmc);
  same(source, M8);
});

test("collapsed sets only the instance folder flag and survives From graph with the style tail", () => {
  const dot = "component Dot(P) {\n  n = 0\n  P . click(n -> n + 1)\n}";
  const calls = [
    "new Dot((1, 2)) as k collapsed",
    "new Dot((3, 4)) as big collapsed . #red point 12",
    "new Dot((i, 0)) for i = [1...3] as row collapsed #blue",
    "new Dot((5, 6)) as collapsed . #green",
    "new Dot((7, 8))",
  ].join("\n");
  const { state } = graph(dot + "\n" + calls);
  const expected = graph(dot + "\n" + calls.replace(/(as \w+) collapsed/g, "$1")).state.expressions.list.slice(1);
  for (const row of expected) {
    if (row.type === "folder" && ["k", "big", "row"].includes(row.title)) row.collapsed = true;
  }
  assert.deepEqual(state.expressions.list.slice(1), expected);
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.ok(source.includes(calls), source);
  assert.deepEqual(graph(source).state.expressions.list.slice(1), expected);
});

test("From graph keeps the typewriter instance when its Shift, Caps and cursor values change", () => {
  const src = readFileSync("examples/typewriter.tmcpp", "utf8");
  const { state, item } = graph(src);
  // Typing edits the caller's text as well. Only instance-local state resets on recompile.
  state.expressions.list.find((e) => e.latex?.startsWith("t_{ext}=")).latex = "t_{ext}=\\left[65\\right]";
  const expected = structuredClone(state.expressions.list.slice(1));
  item("s_{hiftkeys}=0").latex = "s_{hiftkeys}=1";
  item("c_{apskeys}=0").latex = "c_{apskeys}=1";
  item("c_{ursorkeys}=0").latex = "c_{ursorkeys}=1";
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^new FullKeyboard\(text, .* as keys$/m);
  assert.deepEqual(graph(source).state.expressions.list.slice(1), expected);
});

test("a list instance stays intact when a click replaces its initializer with values", () => {
  const src = "component C(i) {\n  m = 0\n  (i, 0) . click(m -> m + i)\n}\nnew C(i) for i = [1...3] as cs";
  const { state } = graph(src);
  const expected = structuredClone(state.expressions.list.slice(1));
  state.expressions.list.find((e) => e.latex?.startsWith("m_{cs}=")).latex = "m_{cs}=\\left[0,2,0\\right]";
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^new C\(i\) for .* as cs$/m);
  assert.deepEqual(graph(source).state.expressions.list.slice(1), expected);
});

test("a changed value cannot mask an edited local formula, name or style", () => {
  const src = "component Button() {\n  n = 0 . hidden\n  (0,0) . click(n -> n + 1)\n}\nnew Button() as k";
  for (const edit of [{ latex: "n_{k}=1+2" }, { latex: "m_{k}=1" }, { latex: "n_{k}=1", color: "#abcd12" }]) {
    const { state, item } = graph(src);
    Object.assign(item("n_{k}=0"), edit);
    assert.match(rebuild(state).warnings.join("\n"), /'k' was edited/);
  }
});

test("M8: an edited instance or if block comes back expanded, with a warning", () => {
  const { state, item } = graph(M8);
  item("d_{s2}=\\left(3,3\\right)-\\left(0,2\\right)").latex = "d_{s2}=\\left(5,5\\right)";
  item("y=\\left\\{m=1:x^{2},-x\\right\\}").latex = "y=\\left\\{m=1:x^{3},-x\\right\\}";
  const { source, warnings } = rebuild(state);
  assert.match(warnings.join("\n"), /'s2' was edited in Desmos/);
  assert.match(warnings.join("\n"), /if block on line 11 was edited/);
  assert.match(source, /^new Spring\(\(0, 0\), \(4, 1\)\) as s1/m);   // the other instance is untouched
  assert.match(source, /^folder "s2" \{\n  d_s2 = \(5, 5\)  \. hidden\n  \(0, 2\) \+ t \* d_s2  #steel\n\}/m);
  assert.match(source, /^y = \{m = 1: x\^3, -x\}  \. #red\nP = \{m = 1: \(2, 4\)\}$/m);
  assert.deepEqual(compile(source).errors, []);
});

test("M8: a line added to an instance's folder in Desmos follows its new line", () => {
  const { state } = graph(M8);
  const folder = state.expressions.list.find((e) => e.type === "folder" && e.title === "s1");
  state.expressions.list.splice(state.expressions.list.indexOf(folder) + 1, 0, { id: "added", type: "expression", latex: "q=7", folderId: folder.id, color: "#2d70b3" });
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^new Spring\(\(0, 0\), \(4, 1\)\) as s1.*\nq = 7$/m);
});

test("M8: imports come back as import lines; library edits are dropped with a warning", () => {
  const libraries = { springs: "color steel #6b7b8c\nclass spring { #steel width 2 }\nlerp(a, b, t) = a + (b - a) * t\ncomponent Dot(P) {\n  P .spring point 8\n}" };
  const src = 'import "springs" as sp\nnew sp.Dot((1, 2)) as d\ny = sp.lerp(0, 2, x) .sp-spring';
  const { state, item } = graph(src, { libraries });
  let { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^import "springs" as sp$/m);
  assert.match(source, /^new sp\.Dot\(\(1, 2\)\) as d$/m);
  assert.match(source, /^y = sp\.lerp\(0, 2, x\)  \.sp-spring$/m);
  assert.doesNotMatch(source, /class spring|color steel|folder "springs"|l_erp/);
  assert.equal(compile(source, { libraries, watermark: false }).tmc, compile(src, { libraries, watermark: false }).tmc);
  item("l_{erp}\\left(a,b,t\\right)=a+\\left(b-a\\right)\\cdot t").latex = "l_{erp}\\left(a,b,t\\right)=a";
  ({ source, warnings } = rebuild(state));
  assert.match(warnings.join("\n"), /edits to items from 'springs' were dropped/);
  assert.match(source, /^import "springs" as sp$/m);
});

test("M8: lines edited in Desmos give back the names as written", () => {
  const { state, item } = graph('score_val = 42\nlabel_y = score_val + 1\n(1, label_y) . label "${score_val}"');
  item("s_{coreval}=42").latex = "s_{coreval}=100";
  item("l_{abely}=s_{coreval}+1").latex = "l_{abely}=s_{coreval}\\cdot 2";
  const { source } = rebuild(state);
  assert.match(source, /^score_val = 100$/m);
  assert.match(source, /^label_y = score_val \* 2$/m);
});

test("an invisible fill, and no fill, both come back as fill 0", () => {
  const src = "polygon((0,0),(1,0),(0,1)) . fill 0";
  const { state, latexToText } = graph(src);
  const poly = state.expressions.list.find((e) => e.latex?.includes("polygon"));
  assert.equal(poly.fill, true); // Text Mode would have turned a plain 0 into fill: false
  assert.match(decompile(state, { latexToText }).source, /fill 0/);
  poly.fill = false; delete poly.fillOpacity;
  assert.match(decompile(state, { latexToText }).source, /fill 0/);
});

test("let comes back as let", () => {
  const { state, latexToText } = graph("let P = (1, 2)\nlet L = ([1, 2], [3, 4]) #red\nP + L");
  const { source } = decompile(state, { latexToText });
  assert.match(source, /^let P = \(1, 2\)$/m);
  assert.match(source, /^let L = \(\[1, 2\], \[3, 4\]\)  #red$/m);
});

test("enum lines come back as written", () => {
  const src = "mode = enum(idle, flying)\ny = if mode = flying then x else -x\n(0, 0) . click(mode++)";
  const { state, latexToText } = graph(src);
  const { source } = decompile(state, { latexToText });
  assert.match(source, /^mode = enum\(idle, flying\)$/m);
  assert.match(source, /^y = if mode = flying then x else -x$/m);
  assert.match(source, /click\(mode\+\+\)/);
});

test("macros, for loops, while loops and lambdas come back as written", () => {
  const src = "macro Glow(shape, look) {\n  shape  look opacity 0\n}\nGlow(x^2 + y^2 < 4, #fa7e19 fill 0.3)\nfor i in [1...2] {\n  P_{i} = (i, 0)\n}\nn = 0\nwhile n < 3 {\n  n++\n}\nM = map([1, 2], (x) => x^2)";
  const { state, latexToText } = graph(src);
  const { source, warnings } = decompile(state, { latexToText });
  assert.deepEqual(warnings, []);
  for (const part of ["macro Glow(shape, look) {", "Glow(x^2 + y^2 < 4, #fa7e19 fill 0.3)", "for i in [1...2] {", "while n < 3 {", "M = map([1, 2], (x) => x^2)"]) assert.ok(source.includes(part), part);
});

test("From graph keeps edited one-sided bounds, domains and explicit palette colours", () => {
  const { state, item } = graph("a = 2 [ : 8] . #blue\n(cos(t), sin(t)) . #red\nr = theta . #blue");
  item("a=2").slider.max = "20";
  const [, , curve, polar] = state.expressions.list;
  curve.parametricDomain = { min: "", max: "360" };
  polar.polarDomain = { min: "1", max: "8" };
  const { source, warnings } = rebuild(state);
  assert.deepEqual(warnings, []);
  assert.match(source, /^a = 2  \[ : 20\] \. #blue$/m);
  const again = graph(source).state.expressions.list;
  assert.equal(again[1].slider.max, "20");
  assert.deepEqual(again[2].parametricDomain, { min: "0", max: "360" });
  assert.equal(again[2].color, curve.color);
  assert.deepEqual(again[3].polarDomain, { min: "1", max: "8" });
  assert.equal(again[3].color, polar.color);
});

test("From graph keeps the order when loop rows move or a macro gains a row", () => {
  const { state } = graph("for i in [1...3] {\n  y = x + i\n}\nmacro Pair() {\n  x = 4\n  x = 5\n}\nPair()");
  const rows = state.expressions.list;
  [rows[1], rows[2]] = [rows[2], rows[1]];
  rows.splice(5, 0, { id: "added", type: "expression", latex: "x=8" });
  const { source, warnings } = rebuild(state);
  assert.equal(warnings.length, 2);
  assert.match(warnings.join(" "), /for loop.*macro/);
  const math = (list) => list.filter((e) => e.type === "expression").map((e) => e.latex);
  assert.deepEqual(math(graph(source).state.expressions.list), math(rows));
});

function handMade(rows) {
  const list = rows.map((row, i) => ({
    id: String(i + 1), type: "expression", color: "#2d70b3",
    ...(typeof row === "string" ? { latex: row } : row),
  }));
  const state = { expressions: { list }, randomSeed: "0123456789abcdef0123456789abcdef" };
  const flat = rebuild(state);
  const folded = decompile(state, { latexToText: latexToTmc, inferLoops: true });
  assert.deepEqual(folded.warnings, []);
  assert.doesNotMatch(flat.source, /for \w+ in/);
  const before = compile(flat.source), after = compile(folded.source);
  assert.deepEqual(before.errors, []);
  assert.deepEqual(after.errors, []);
  assert.equal(after.tmc, before.tmc);
  assert.deepEqual(textToRaw(buildConfig({}), after.tmc)[0].diagnostics, []);
  return folded.source;
}

test("loop recovery respects folder boundaries and preserves subscripts, coefficients and styles", () => {
  const source = handMade([
    { id: "f", type: "folder", title: "Points", collapsed: true },
    ...[1, 2, 3, 4].map((n) => ({ folderId: "f", latex: `P_{${n}}=\\left(${n},0\\right)`, pointSize: "12" })),
    "y=7x", "y=5x", "y=3x",
  ]);
  assert.match(source, /folder "Points" collapsed \{\n  for i in \[1\.\.\.4\] \{\n    P_\{i\} = \(i, 0\)  \. #blue point 12\n  \}\n\}/);
  assert.match(source, /for i in \[7, 5 \.\.\. 3\] \{\n  y = i x  \. #blue/);
});

test("loop recovery picks a fresh name and lists irregular values in graph order", () => {
  const source = handMade(["y=i+0.5", "y=i+4", "y=i+2", "y=i+1.5"]);
  assert.match(source, /for i2 in \[0\.5, 4, 2, 1\.5\] \{\n  y = i \+ i2/);
});

test("loop recovery skips changing styles, labels, gaps, and unrelated numeric slots", () => {
  const source = handMade([
    "y=x+1", "y=x+2", { latex: "y=x+3", color: "#c74440" },
    { type: "text", text: "y=x+4" },
    "y=x+5", "y=x+6", "", "y=x+7",
    ...[1, 2, 3].map((n) => ({ latex: "(1,2)", showLabel: true, label: "Point " + n })),
    "(1,2)", "(2,3)", "(3,4)",
  ]);
  assert.doesNotMatch(source, /for \w+ in/);
});

test("loop recovery skips metadata, digits in names and unsuccessful recompilations", () => {
  const { state } = graph("y = x + 1\ny = x + 2\ny = x + 3");
  const opts = { latexToText: latexToTmc, inferLoops: true };
  assert.deepEqual(decompile(state, opts), rebuild(state));
  // x2, x3 and x4 are distinct names. A loop over their last digit would spell xi.
  assert.doesNotMatch(handMade(["y=x2", "y=x3", "y=x4"]), /for \w+ in/);
  const list = ["a=1", "a=2", "a=3"].map((latex, i) => ({ type: "expression", id: String(i), latex }));
  const invalid = { expressions: { list } };
  assert.match(compile(rebuild(invalid).source).errors[0].message, /already defined/);
  assert.deepEqual(decompile(invalid, opts), rebuild(invalid));
});

test("a live patch on another row cannot hide restyling behind a refreshed metadata hash", () => {
  const src = "a = 2 [ : 10]\ny = x . #blue width 4\ny = x + 1";
  const { state } = graph(src);
  const list = state.expressions.list;
  list[1].slider.max = "15";
  list[2].lineWidth = "9";
  list[3].latex = "y=x+2";
  list[0] = metaItem(buildMeta(compile(src.replace("x + 1", "x + 2")), list.slice(1)));
  const { source } = rebuild(state);
  assert.match(source, /^a = 2  \[ : 15\]$/m);
  const line = graph(source).state.expressions.list[2];
  assert.equal(line.lineWidth, "9");
  assert.equal(line.color, list[2].color);
  assert.equal(line.lineOpacity, list[2].lineOpacity);
  assert.match(source, /^y = x \+ 2$/m);
});

test("a live patch only refreshes the math and block hashes it replaced", () => {
  const src = "a = 2 [0 : 10]\nfor i in [1...3] {\n  y = x + i\n}\ny = 2x";
  const { state } = graph(src);
  const list = state.expressions.list;
  list[1].latex = "a=7"; // dragged before a change to the slider bounds
  list[2].latex = "y=x+9"; // manually edited part of the loop
  const next = src.replace("0 : 10", "0 : 12").replace("y = 2x", "y = 3x");
  const after = graph(next).state.expressions.list;
  list[1].slider = after[1].slider;
  list[5].latex = after[5].latex;
  const updates = [{ id: "t1", sliderBounds: { max: "12" } }, { id: "t5", latex: list[5].latex }];
  list[0] = metaItem(buildMeta(compile(next), list, null, updates));
  const { source, warnings } = rebuild(state);
  assert.match(source, /^a = 7  \[0 : 12\]$/m);
  assert.match(source, /^y = x \+ 9$/m);
  assert.match(source, /^y = 3x$/m);
  assert.match(warnings.join(" "), /for loop/);
});

test("from graph: restrictions on operands become piecewise TMC can read", async () => {
  const { tidyMath } = await import("../src/decompile.js");
  // An update's value conditions the whole update; a bare action gets a piecewise.
  assert.equal(tidyMath("L = {g = 0: g -> 1{k = p}, R{k = r}}"), "L = {g = 0: {k = p: g -> 1}, {k = r: R}}");
  assert.equal(tidyMath("A = a -> 0, b -> min(b + 1, 9){a = 0}"), "A = a -> 0, {a = 0: b -> min(b + 1, 9)}");
  assert.equal(tidyMath("G = K{t > 0}, H{g = 1}{d = 0}"), "G = {t > 0: K}, {d = 0: {g = 1: H}}");
  assert.equal(tidyMath("T(p){p.y < 20} with p = q + r"), "{p.y < 20: T(p)} with p = q + r");
  // A restriction ending a single statement stays, as does a piecewise after an operator.
  assert.equal(tidyMath("H = h -> 1{h = 0}"), "H = h -> 1{h = 0}");
  assert.equal(tidyMath("polygon((0, 0), (1, 0), (1, 1)){g = 1}{a >= 1}"), "polygon((0, 0), (1, 0), (1, 1)){g = 1}{a >= 1}");
  assert.equal(tidyMath("q = x * {g = 1}"), "q = x * {g = 1}");
  // Text Mode's line wrapping outside brackets is joined.
  assert.equal(tidyMath("[a, b] ~\n[1.5 ... 2.5]"), "[a, b] ~ [1.5 ... 2.5]");
  assert.equal(tidyMath("y = f(x)\nwith x = 2"), "y = f(x) with x = 2");
});

test("from graph: sums, products, regressions, .length and dt convert from LaTeX", () => {
  assert.equal(latexToTmc(String.raw`D\left(t\right)=\min\left(\sum_{n=1}^{4}\left\{t\left[n\right].y\ge20\ :\ 1,\ 0\right\},\ 1\right)`),
    "D(t) = min(sum({t[n].y >= 20 : 1, 0} from n = 1 to 4), 1)");
  assert.equal(latexToTmc(String.raw`\prod_{n=1}^{3}n+1`), "product(n from n = 1 to 3) + 1");
  assert.equal(latexToTmc(String.raw`\left[a,\ b\right]\sim\left[1.5...2.5\right]`), "[a, b] ~ [1.5...2.5]");
  assert.equal(latexToTmc(String.raw`d_{ig}.\operatorname{length}-1`), "d_ig.length - 1");
  assert.equal(latexToTmc(String.raw`M\left(\operatorname{dt}\right)`), "M(dt)");
});

test("From graph writes TMC++ sums, products and integrals, preserving every row and style", () => {
  const { state, latexToText } = graph(`y = sum(n^2 from n = 1 to 4) + 1  #blue dashed width 3
y = product(k from k = -2 to floor(x) + 1)  #red dotted opacity 0.7
y = integral(t^2 from t = 1/2 to x + 1) * 3  #purple width 5
y = sum(product(k from k = 1 to n) from n = {x = 1: 2, 3} to 6)  #orange
y = integral(integral(u*t from u = 0 to t) from t = 0 to x)  #blue
y = integral(sin(theta) from theta = 0 to pi)  #red
y = integral(t_1 from t_1 = 0 to 1)  #green
y = sum(sum(-j from j = 1 to i) from i = 1 to 4) + 2  #green
y = integral(d from t = 0 to 2)  #blue
y = integral(x*d from t = 0 to 2)  #orange`);
  state.expressions.list.shift(); // no source note to supply the spelling
  const { source, warnings, fromMeta } = decompile(state, { latexToText });
  assert.equal(fromMeta, false);
  assert.deepEqual(warnings, []);
  assert.match(source, /sum\(n\^2 from n = 1 to 4\) \+ 1/);
  assert.match(source, /product\(k from k = -2 to floor\(x\) \+ 1\)/);
  assert.match(source, /integral\(t\^2 from t = 1 \/ 2 to x \+ 1\) \* 3/);
  assert.match(source, /sum\(product\(k from k = 1 to n\) from n = /);
  assert.match(source, /integral\(integral\(u \* t from u = 0 to t\) from t = 0 to x\)/);
  assert.match(source, /integral\(x \* d from t = 0 to 2\)/);
  assert.match(source, /sum\(sum\(-j from j = 1 to i\) from i = 1 to 4\) \+ 2/);
  assert.deepEqual(graph(source).state.expressions.list.slice(1), state.expressions.list);
});

test("From graph recovers an edited integral but keeps untouched Text Mode as written", () => {
  const { state, latexToText, item } = graph("y = sum n=(1...4) n  #blue\ny = x  #red dashed width 4");
  item("y=x").latex = String.raw`y=\int_{0}^{x}t^{2}dt`;
  const { source, warnings } = decompile(state, { latexToText });
  assert.deepEqual(warnings, []);
  assert.match(source, /^y = sum n=\(1\.\.\.4\) n  #blue$/m);
  assert.match(source, /^y = integral\(t\^2 from t = 0 to x\)  #red dashed width 4$/m);
  assert.deepEqual(graph(source).state.expressions.list.slice(1), state.expressions.list.slice(1));
});

test("from graph: a regression comes back without a style", () => {
  const state = { version: 11, graph: { viewport: { xmin: -10, xmax: 10, ymin: -10, ymax: 10 } }, expressions: { list: [
    { type: "expression", id: "1", color: "#6042a6", latex: String.raw`\left[a,\ b\right]\sim\left[1.5,\ 2.5\right]` }] } };
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.match(source, /^\[a, b\] ~ \[1\.5, 2\.5\]$/m);
});

test("from graph: style values that draw the same as Desmos's defaults are left out", () => {
  const item = (id, latex, extra) => ({ type: "expression", id, color: "#c74440", latex, ...extra });
  const state = { version: 11, graph: { viewport: { xmin: -10, xmax: 10, ymin: -10, ymax: 10 } }, expressions: { list: [
    item("1", "y=x^{2}", { lineWidth: "2.5", lineOpacity: "1" }),
    item("2", "y=x^{3}", { lineWidth: "5", lineOpacity: "0.9" }),
    item("3", "\\left(1,2\\right)", { pointSize: "8", pointOpacity: "1" }),
    item("4", "\\operatorname{polygon}\\left(\\left(0,0\\right),\\left(1,0\\right),\\left(0,1\\right)\\right)", { fillOpacity: "0.4" })] } };
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.match(source, /^y = x\^2$/m);
  assert.match(source, /^y = x\^3  \. #red width 5 opacity 0\.9$/m); // 0.9 draws lighter than the default: kept
  assert.match(source, /^\(1, 2\)  \. #red$/m);
  assert.match(source, /^polygon\(\(0, 0\), \(1, 0\), \(0, 1\)\)  \. #red$/m);
});

test("from graph: a colour changed by hand comes back, even to another palette colour", () => {
  const { state, item } = graph("a = 2  [0 : 5]\ny = a * x^2  . width 2.5\ny = sin(2x)\ny = x\nc = rgb(0, 0, 0)\ny = a sqrt(x)\n");
  item("y=\\operatorname{sin}\\left(2\\cdot x\\right)").color = "#fa7e19"; // orange, by hand
  item("y=a\\cdot \\sqrt{x}").colorLatex = "c";
  const { source } = decompile(state, { latexToText: latexToTmc });
  assert.match(source, /^y = sin\(2x\)  \. #orange$/m);
  assert.match(source, /^y = a sqrt\(x\)  \. #\(c\)$/m);
  assert.match(source, /^y = x$/m); // still its automatic colour: nothing written
  assert.match(source, /^y = a \* x\^2  \. width 2\.5$/m);
  assert.doesNotMatch(source, /\s\.\s*$/m); // never a bare "."
});

test("from graph: graphs saved before colours were recorded keep the old palette rule", () => {
  const r = compile("y = sin(2x)\ny = x\n", {});
  const [, state] = textToRaw(buildConfig({}), r.tmc);
  assignIds(state, r.items);
  desmosLoad(state);
  const meta = buildMeta(r, state.expressions.list, state.expressions.ticker);
  for (const entry of Object.values(meta.exprs)) delete entry.c; // as written before this change
  state.expressions.list.unshift(metaItem(meta));
  state.expressions.list.find((e) => e.latex === "y=x").color = "#fa7e19";
  assert.match(decompile(state, { latexToText: latexToTmc }).source, /^y = x$/m);
});
