// M4: rebuild TMC++ source from a Desmos graph state.
//
// Items with metadata come back as written when nothing changed (math via a LaTeX hash, styles via
// a recompiled comparison), and as classes + inline overrides when they were restyled in Desmos.
// Items without metadata (added in the Desmos UI) come back as plain math + inline tokens.
//
// latexToText(latex) -> TMC math text is injected: it needs Desmos's own LaTeX parser,
// which only exists on desmos.com (the extension passes one built from text-mode-core).

import { buildConfig, textToRaw } from "./tmc-core.js";
import { compile, isWatermarkSeed } from "./compile.js";
import { readMeta, fnv1a, itemHash, META_ID } from "./meta.js";
import { recoverLoops } from "./recover-loops.js";
import { identifiers, substitute } from "./components.js";
import { desmosName } from "./implicit.js";

const AUTO_COLORS = new Set(["#c74440", "#2d70b3", "#388c46", "#348543", "#6042a6", "#fa7e19", "#000000"]); // #348543: text-mode-core's own green, used when it isn't given Desmos's colours
const BUILTIN = { "#c74440": "red", "#2d70b3": "blue", "#388c46": "green", "#6042a6": "purple", "#fa7e19": "orange", "#000000": "black" };
const ORIENT = (o) => o.replace(/_/g, "-");

// Style keys we compare and turn back into tokens. Everything else is identity, content or slider.
const STYLE_KEYS = [
  "color", "colorLatex", "hidden", "secret", "lines", "lineStyle", "lineWidth", "lineOpacity", "fill", "fillOpacity",
  "points", "pointSize", "pointOpacity", "pointStyle", "dragMode",
  "label", "showLabel", "labelSize", "labelOrientation", "labelAngle", "suppressTextOutline",
  "interactiveLabel", "editableLabelMode", "displayEvaluationAsFraction",
];
// What a missing key means, so a value Desmos stored that draws the same as leaving it out is not
// written back. Checked by rendering both in Desmos: width 2.5, line and point opacity 1, point size 8
// and fill 0.4 draw the same as missing; line opacity 0.9 (which the style menu can store) and point
// size 9 do not, so those stay.
const DEFAULTS = {
  hidden: false, secret: false, suppressTextOutline: false, interactiveLabel: false,
  displayEvaluationAsFraction: false, lineStyle: "SOLID", pointStyle: "POINT",
  labelOrientation: "default", labelSize: "1", labelAngle: "0",
  lineWidth: "2.5", lineOpacity: "1", pointSize: "8", pointOpacity: "1", fillOpacity: "0.4",
};

const isInvisibleFill = (x) => typeof x === "string" && /^\(?\s*(1\s*(\\cdot|\*)\s*10\^\{-7\}|0\.0000001|1e-7)\s*\)?$/.test(x.trim());

/** The comparable style of a raw item, with Desmos's dropped defaults filled back in. */
export function styleView(item) {
  const v = {};
  for (const k of STYLE_KEYS) {
    const val = item[k] ?? DEFAULTS[k];
    if (val !== undefined) v[k] = typeof val === "number" || (typeof val === "string" && /^-?\d*\.?\d+$/.test(val)) ? String(Number(val)) : val;
  }
  if (v.lines === false) { delete v.lineWidth; delete v.lineOpacity; delete v.lineStyle; }
  // No fill and TMC++'s invisible fill (fill 0 compiles to 1e-7) both read back as fill 0.
  if (v.fill === false || isInvisibleFill(v.fillOpacity)) { v.fill = true; v.fillOpacity = "0"; }
  if (!v.showLabel) { delete v.labelSize; delete v.labelOrientation; delete v.labelAngle; delete v.suppressTextOutline; delete v.interactiveLabel; delete v.editableLabelMode; if (!v.label) delete v.label; delete v.showLabel; }
  if (v.points === false) { delete v.pointSize; delete v.pointOpacity; delete v.pointStyle; }
  if (item.clickableInfo?.enabled && item.clickableInfo.latex) {
    v.onClick = item.clickableInfo.latex;
    if (item.clickableInfo.description) v.clickDescription = item.clickableInfo.description;
  }
  return v;
}

const cfgNode = buildConfig({});

/**
 * The raw item TMC++ would produce for one statement (with the given classes and colours),
 * and whether that statement sets a colour itself (otherwise Desmos picks one automatically).
 */
function probe(header, statement) {
  const r = compile(`${header}\n${statement}`, { defaultSettings: {}, watermark: false });
  if (r.errors.length) return null;
  const [{ diagnostics }, state] = textToRaw(cfgNode, r.tmc);
  if (diagnostics.some((d) => d.severity === "error")) return null;
  const item = state.expressions.list.at(-1);
  if (!item) return null;
  const lastLine = r.tmc.trim().split("\n").at(-1);
  return { item, explicitColor: /\bcolor:/.test(lastLine) };
}

// Desmos writes a click, drag or slider value into the assignment's LaTeX. Recreate the
// original assignment from the note and put back just that value for the hash check. This
// works with existing notes and still catches renamed locals, formulas and style edits.
const number = String.raw`-?(?:\d+(?:\.\d*)?|\.\d+)`;
const value = `(?:${number}|\\(${number},${number}\\))`;
const literal = new RegExp(`^(?:${value}|\\[(?:${value}(?:,${value})*)?\\])$`);
const isValue = (rhs) => literal.test(rhs.replace(/\\(?:left|right)|\s/g, ""));

function changedLocal(entry, item, list) {
  const math = entry.mc ?? entry.m;
  const match = /^([A-Za-z]_\{[A-Za-z0-9]+\}=)(.+)$/.exec(item.latex ?? "");
  if (!match || !math || !isValue(match[2])) return false;
  const original = probe("", math)?.item.latex;
  if (!original?.startsWith(match[1]) || entry.ih !== itemHash({ ...item, latex: original })) return false;
  if (isValue(original.slice(match[1].length))) return true;
  // A list instance can start with a comprehension, then receive a list on click.
  const target = match[1].slice(0, -1) + "\\to";
  return list.some((e) => e.clickableInfo?.latex?.includes(target) || e.latex?.includes(target));
}

/**
 * Whether a row's colour is still the one it was given automatically, for a row whose source sets
 * none. The metadata records the colour each row had when the graph loaded, so a change by hand is
 * seen even when it picks another palette colour; older graphs fall back to "any palette colour".
 */
function automaticColor(entry, color) {
  const c = (color ?? "").toLowerCase();
  if (entry?.c !== undefined) return c === entry.c.toLowerCase();
  return AUTO_COLORS.has(c);
}

/** Compare two style views; colour only counts when the source set one or the graph's isn't automatic. */
function sameStyle(p, actualView, entry) {
  const a = { ...styleView(p.item) }, b = { ...actualView };
  if (!p.explicitColor && automaticColor(entry, b.color)) { delete a.color; delete b.color; }
  return JSON.stringify(a) === JSON.stringify(b);
}

const SLIDER_DEFAULTS = { loopMode: "LOOP_FORWARD_REVERSE", animationPeriod: 4000, playDirection: 1 };
/** Slider settings that matter for the source (the play/pause state and the value don't). */
function sliderView(s) {
  if (!s || (s.min === undefined && s.max === undefined)) return null;
  const v = { ...SLIDER_DEFAULTS, ...s };
  return JSON.stringify([v.min, v.max, v.step ?? "", v.loopMode, v.animationPeriod, v.playDirection]);
}

/**
 * Math as one tail token. Spaces next to symbols can go (a + b -> a+b), but a space between two
 * words is meaningful (2 pi, x for i), so then the whole value is bracketed instead: (a pi).
 */
export function oneToken(text) {
  const t = text.trim().replace(/\s*([^\w\s.])\s*/g, "$1");
  return /\s/.test(t) ? `(${t.replace(/\s+/g, " ")})` : t;
}

/** A value as a token argument: numbers as-is, LaTeX expressions as one token. */
function valueText(v, latexToText) {
  const s = String(v);
  if (/^-?\d*\.?\d+$/.test(s)) return s.replace(/^(-?)\./, "$10"); // .95 -> 0.95
  try { return oneToken(latexToText(s)); } catch { return s; }
}

const balanced = (s) => {
  let d = 0;
  for (const c of s) { if (c === "(") d++; else if (c === ")" && --d < 0) return false; }
  return d === 0;
};

/** Tokens that turn `from` (style view) into `to`, for the keys where they differ. */
function overrideTokens(from, to, ctx) {
  const t = [], raw = [];
  const diff = (k) => JSON.stringify(from[k]) !== JSON.stringify(to[k]);
  const hexName = (hex) => ctx.colorNames.get(hex) ?? ctx.palette[hex] ?? null;
  if (to.colorLatex) {
    // A colour set by an expression (c_1, rgb(...)) wins over the plain colour in Desmos.
    if (diff("colorLatex")) t.push(`#(${ctx.latexToText(to.colorLatex)})`);
  } else if (diff("color") && to.color) { const n = hexName(to.color.toLowerCase()); t.push(n ? `#${n}` : to.color.toLowerCase()); }
  if (diff("lines") && to.lines === false) t.push("opacity", "0");
  if (to.lines !== false) {
    if (diff("lineStyle") && to.lineStyle) t.push(to.lineStyle.toLowerCase());
    if (diff("lineWidth") && to.lineWidth !== undefined) t.push("width", valueText(to.lineWidth, ctx.latexToText));
    if (diff("lineOpacity") && to.lineOpacity !== undefined) t.push("opacity", valueText(to.lineOpacity, ctx.latexToText));
  }
  if (diff("fill") && to.fill === false) t.push("fill", "0");
  if (to.fill !== false && diff("fillOpacity") && to.fillOpacity !== undefined) t.push("fill", valueText(to.fillOpacity, ctx.latexToText));
  if (to.points !== false) {
    if (diff("pointSize") && to.pointSize !== undefined) t.push("point", valueText(to.pointSize, ctx.latexToText));
    if (diff("pointOpacity") && to.pointOpacity !== undefined) t.push("point-opacity", valueText(to.pointOpacity, ctx.latexToText));
    if (diff("pointStyle")) to.pointStyle === "POINT" ? raw.push('points: @{ style: "POINT" }') : t.push(to.pointStyle.toLowerCase());
  } else if (diff("points")) raw.push("points: false");
  if (diff("dragMode") && to.dragMode) t.push("drag", to.dragMode.toLowerCase());
  if (diff("hidden")) to.hidden ? t.push("hidden") : raw.push("hidden: false");
  if (diff("secret")) to.secret ? t.push("secret") : raw.push("secret: false");
  if (diff("displayEvaluationAsFraction") && to.displayEvaluationAsFraction) t.push("fraction");
  if ((diff("label") || diff("showLabel")) && to.label) t.push("label", JSON.stringify(to.label));
  if (to.label) {
    if (diff("labelOrientation") && to.labelOrientation) t.push(ORIENT(to.labelOrientation));
    if (diff("labelSize") && to.labelSize !== undefined) t.push("label-size", valueText(to.labelSize, ctx.latexToText));
    if (diff("labelAngle") && to.labelAngle !== undefined) t.push("label-angle", valueText(to.labelAngle, ctx.latexToText));
    if (diff("suppressTextOutline") && to.suppressTextOutline) t.push("no-outline");
    if (diff("interactiveLabel") && to.interactiveLabel) t.push("hover");
    if (diff("editableLabelMode") && to.editableLabelMode) t.push(to.editableLabelMode === "MATH" ? "editable-math" : "editable");
  }
  if (diff("onClick") && to.onClick) {
    let action = ctx.latexToText(to.onClick).trim();
    if (/^\(.*\)$/.test(action) && balanced(action.slice(1, -1))) action = action.slice(1, -1); // (a -> 1, b -> 2)
    t.push(`click(${action})`);
  }
  if (diff("clickDescription") && to.clickDescription) t.push("click-label", JSON.stringify(to.clickDescription));
  raw.push(...(ctx.extraRaw ?? []));
  if (raw.length) t.push(`@{ ${raw.join(", ")} }`);
  return t;
}

/** Slider bounds and playback from a raw item, as TMC++ (or "" when it isn't a bounded slider). */
function sliderText(item, latexToText) {
  const s = item.slider;
  if (!s) return "";
  // Desmos keeps old slider settings on expressions that are no longer sliders: only `name = number` is one.
  if (!/^[A-Za-z](_\{?[A-Za-z0-9]+\}?)?=-?\d*\.?\d+$/.test(item.latex ?? "")) return "";
  const v = (x) => (x === undefined || x === "" ? "" : latexToText(String(x)).trim());
  const step = v(s.step);
  // Desmos may keep only one bound (a max with the default min): write [ : 3532.91].
  const bounded = s.min !== undefined || s.max !== undefined;
  let out = bounded ? `[${v(s.min)} : ${v(s.max)}${step && step !== "0" ? ` : ${step}` : ""}]` : "";
  const play = [];
  if (s.isPlaying) play.push("play");
  const mode = { LOOP_FORWARD: "loop", LOOP_FORWARD_REVERSE: "bounce", PLAY_ONCE: "once", PLAY_INDEFINITELY: "forever" }[s.loopMode];
  if (mode && mode !== "bounce") play.push(mode); // bounce is Desmos's default
  if (s.playDirection === -1) play.push("reverse");
  if (s.animationPeriod && s.animationPeriod !== 4000) {
    const ms = s.animationPeriod;
    play.push(ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`);
  }
  return play.length ? `${out} . ${play.join(" ")}`.trim() : out;
}

function domainText(item, latexToText) {
  // A parametric's t range (0 to 360 in a degree-mode graph, say) or a polar θ range has no
  // token: write it raw, as Text Mode reads it: domain: @{ t: @{ min, max } } (theta for polar).
  // Desmos stores an untouched bound as "" (not missing): that means its default.
  const polar = !item.parametricDomain && item.polarDomain;
  const pd = item.parametricDomain ?? item.polarDomain;
  const [d0, d1] = polar ? ["0", "12*pi"] : ["0", "1"];
  const bound = (x, d) => (x === undefined || x === null || String(x).trim() === "" ? d : valueText(x, latexToText));
  const lo = pd ? bound(pd.min, d0) : d0, hi = pd ? bound(pd.max, d1) : d1;
  return lo !== d0 || hi !== d1 ? `domain: @{ ${polar ? "theta" : "t"}: @{ min: ${lo}, max: ${hi} } }` : "";
}

const q = (s) => JSON.stringify(s);

/** The bracket matching s[k], forwards for an opener and backwards for a closer; -1 if none. */
function matching(s, k) {
  const pairs = { "(": ")", "[": "]", "{": "}", ")": "(", "]": "[", "}": "{" };
  const step = "([{".includes(s[k]) ? 1 : -1, self = s[k], other = pairs[self];
  for (let j = k, d = 0; j >= 0 && j < s.length; j += step) {
    if (s[j] === self) d++;
    else if (s[j] === other && --d === 0) return j;
  }
  return -1;
}

/** Whether s has a comma, or a colon, outside every bracket. */
const topLevel = (s, ch) => {
  let d = 0;
  for (const c of s) { if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--; else if (c === ch && d === 0) return true; }
  return false;
};

/**
 * Math converted from a hand-made graph, made readable by the TMC parser. Text Mode may wrap a long
 * statement over lines (after ~ or *, before with), which TMC++ reads as separate statements, so
 * line breaks outside brackets are joined. Desmos also lets a restriction follow any operand
 * (gameStart -> 1{key = p}, Reset{key = r}: the update is skipped when it fails), but TMC reads one
 * only at the end of a statement, so the others become piecewise: X{c} -> {c: X}, which Desmos
 * treats the same way. An update's new value conditions the whole update: {key = p: gameStart -> 1}.
 */
export function tidyMath(math) {
  let s = "";
  for (let k = 0, d = 0; k < math.length; k++) {
    const c = math[k];
    if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--;
    if (c === "\n" && d === 0) { s = s.trimEnd() + " "; while (/[ \t]/.test(math[k + 1] ?? "")) k++; }
    else s += c;
  }
  // A list of actions has commas outside brackets; the commas of a `for` or `with` clause don't count
  // (T(x, y) for x = [1...3], y = [1...2]{c} is one drawing, whose restriction stays at the end).
  const listy = topLevel(beforeClause(s), ",");
  for (let guard = 0; guard < 1000; guard++) {
    let lifted = false;
    for (let k = 0, depth = 0; k < s.length; k++) {
      const c = s[k];
      if (c !== "{") { if ("([".includes(c)) depth++; else if (")]".includes(c) || c === "}") depth--; continue; }
      let p = k - 1;
      while (p >= 0 && /\s/.test(s[p])) p--;
      const end = matching(s, k);
      if (end < 0) return s;
      const cond = s.slice(k + 1, end);
      // A restriction follows an operand; a piecewise follows an operator, a comma or a bracket.
      const restriction = p >= 0 && /[\w)\]}.]/.test(s[p]) && !/\b(for|with|and|or|in)$/.test(s.slice(0, p + 1)) && !topLevel(cond, ":");
      if (!restriction) { depth++; continue; }
      // At the end of a single statement TMC reads it already, as Desmos does.
      if (depth === 0 && !listy && /^(\s*\{[^]*\})*\s*$/.test(s.slice(end + 1)) && restrictionsOnly(s.slice(end + 1))) { k = end; continue; }
      let q = p + 1;
      for (;;) {
        const b = s[q - 1];
        if (b === undefined) break;
        if (")]}".includes(b)) { const o = matching(s, q - 1); if (o < 0) break; q = o; }
        else if (/[\w.]/.test(b)) q--;
        else break;
        if (s[q] === "{") break; // a piecewise is a whole operand; nothing before it belongs to it
      }
      // The new value of an update: condition the whole update instead (x -> 1{c} -> {c: x -> 1}),
      // since {c: 1} reads back as the bare restriction {c}, which an update can't take.
      const upd = s.slice(0, q).match(/([A-Za-z][\w.]*(?:\[[^\[\]]*\])?)\s*->\s*$/);
      if (upd) q -= upd[0].length;
      s = `${s.slice(0, q)}{${cond.trim()}: ${s.slice(q, p + 1)}}${s.slice(end + 1)}`;
      lifted = true;
      break;
    }
    if (!lifted) return s;
  }
  return s;
}

/** s up to its first `for` or `with` outside every bracket. */
function beforeClause(s) {
  for (let k = 0, d = 0; k < s.length; k++) {
    const c = s[k];
    if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--;
    else if (d === 0 && /\s/.test(c) && /^\s(for|with)\s/.test(s.slice(k))) return s.slice(0, k);
  }
  return s;
}

/** Whether s is nothing but restrictions ({...}{...}), each one bracket-balanced. */
function restrictionsOnly(s) {
  let k = 0;
  while (k < s.length) {
    while (/\s/.test(s[k] ?? "")) k++;
    if (k >= s.length) return true;
    if (s[k] !== "{") return false;
    const e = matching(s, k);
    if (e < 0) return false;
    k = e + 1;
  }
  return true;
}

// Measured after Calc.setState: the calculator exposes #348543 in Calc.colors
// but stores #388c46 for that green. Raw Text Mode states keep the original hex.
function graphColor(hex, config) {
  const color = hex?.toLowerCase();
  return config && color === "#348543" ? "#388c46" : color;
}

// A standalone probe always starts with the first colour. Try omitting alternate
// colours in the whole file, leaving a fixed colour between probes so one changed
// row doesn't shift the next one's rotation. Verify the combined result as well.
function omitAutomaticColors(lines, candidates, config, loopRows) {
  if (!candidates.length) return;
  function parse(source) {
    const r = compile(source.join("\n"), { watermark: false });
    if (r.errors.length) return null;
    const [{ diagnostics }, state] = textToRaw(config ?? cfgNode, r.tmc);
    if (!state || diagnostics.some((d) => d.severity === "error")) return null;
    const rows = state.expressions.list;
    if (rows.length !== r.items.length) return null;
    return { rows, byLine: new Map(r.items.map((it, i) => [it.line - 1, rows[i]])) };
  }
  try {
    const original = parse(lines);
    if (!original) return;
    const shorter = lines.slice();
    for (const parity of [0, 1]) {
      const batch = candidates.filter((_, i) => i % 2 === parity);
      if (!batch.length) continue;
      const trial = lines.slice();
      for (const c of batch) trial[c.line] = c.bare;
      const parsed = parse(trial);
      if (!parsed) continue;
      for (const c of batch) {
        if (graphColor(parsed.byLine.get(c.line)?.color, config) === c.color) shorter[c.line] = c.bare;
      }
    }
    if (!candidates.some((c) => shorter[c.line] !== lines[c.line])) return;
    if (JSON.stringify(parse(shorter)?.rows) !== JSON.stringify(original.rows)) return;
    for (const c of candidates) {
      if (shorter[c.line] === lines[c.line]) continue;
      lines[c.line] = c.bare;
      const row = loopRows?.get(c.line);
      if (row) row.tail = c.tail;
    }
  } catch { /* Keep every explicit colour if the comparison fails. */ }
}

// Without a note we can only infer a spelling. Keep numeric, short and coordinate
// subscripts, and don't shadow a different spelling already used in the file.
function plainNames(source) {
  const names = new Set(identifiers(source));
  const replacements = new Map();
  for (const name of names) {
    if (!/^[a-z]_[a-zA-Z]{2,}$/.test(name)) continue;
    const plain = name.replace("_", "");
    if (/^[xyz]_/.test(name)) replacements.set(name, name[0] + "_{" + name.slice(2) + "}");
    else if (!names.has(plain) && desmosName(plain) === name && desmosName(plain, true) === name) {
      replacements.set(name, plain);
    }
  }
  if (!replacements.size) return source;
  try {
    const before = compile(source, { watermark: false });
    if (before.errors.length) return source;
    // The compiler also sees aliases such as sc_ore and references in interpolations.
    for (const name of Object.keys(before.names)) replacements.delete(name);
    const renamed = substitute(source, (name) => replacements.get(name));
    if (renamed === source) return source;
    const after = compile(renamed, { watermark: false });
    if (!after.errors.length && after.tmc === before.tmc) return renamed;
  } catch { /* Preserve the original spelling if the file can't be checked. */ }
  return source;
}

/**
 * Rebuild TMC++ from a Desmos state.
 * @param {object} state      Calc.getState()
 * @param {object} opts
 * @param {(latex:string)=>string} opts.latexToText  LaTeX -> TMC math text
 * @param {(item:object)=>string} [opts.itemToTmc]   a whole raw item -> TMC text (tables, images)
 * @param {object} [opts.config]   Live calculator Text Mode config. Omit for raw Node states.
 * @param {boolean} [opts.inferLoops]   try numeric loops on graphs without metadata
 * @returns {{ source: string, warnings: string[], fromMeta: boolean }}
 */
export function decompile(state, { latexToText: fromLatex, itemToTmc = null, inferLoops = false, config = null }) {
  const warnings = [];
  const list = state.expressions?.list ?? [];
  const found = readMeta(list);
  const meta = found?.meta ?? null;
  const candidates = [];
  const loopRows = inferLoops && !found ? new Map() : null;
  // Math converted back from Desmos uses Desmos's names (s_coreval); give back the names as
  // written (score_val) from the table the compiler kept.
  const names = meta?.names ?? {};
  const latexToText = Object.keys(names).length
    ? (latex) => substitute(fromLatex(latex), (n) => names[n])
    : fromLatex;
  const exprs = meta?.exprs ?? {};
  const classes = meta?.classes ?? {};
  const colors = meta?.colors ?? {};
  const palette = found ? BUILTIN : Object.fromEntries(Object.entries((config ?? cfgNode).colors)
    .map(([n, h]) => [graphColor(h, config), n.toLowerCase()]));
  const ctx = { latexToText, palette, colorNames: new Map(Object.entries(colors).map(([n, h]) => [h.toLowerCase(), n])) };

  // Header shared by every probe: the palette and classes, so tails mean the same as when written.
  const header = [
    ...Object.entries(colors).map(([n, h]) => `color ${n} ${h}`),
    ...Object.entries(classes).map(([n, toks]) => `class ${n} { ${toks} }`),
  ].join("\n");

  const lines = [];
  if (meta?.settings?.length) lines.push(...meta.settings);
  else {
    const g = state.graph ?? {};
    const vp = g.viewport;
    const parts = [];
    const r = (x) => Math.round(x * 1e4) / 1e4;
    if (vp && !(vp.xmin === -10 && vp.xmax === 10 && vp.ymin === -10 && vp.ymax === 10)) parts.push(`x [${r(vp.xmin)} : ${r(vp.xmax)}] y [${r(vp.ymin)} : ${r(vp.ymax)}]`);
    if (g.degreeMode) parts.push("degrees");
    if (g.showGrid === false) parts.push("no-grid");
    if (g.userLockedViewport) parts.push("lock");
    const raw = [];
    for (const k of ["showXAxis", "showYAxis", "xAxisNumbers", "yAxisNumbers"]) if (g[k] === false) raw.push(`${k}: false`);
    if (g.polarMode) raw.push("polarMode: true");
    if (state.randomSeed && !isWatermarkSeed(state.randomSeed)) raw.push(`randomSeed: ${q(state.randomSeed)}`);
    if (raw.length) parts.push(`@{ ${raw.join(", ")} }`);
    if (parts.length) lines.push(`settings ${parts.join(" ")}`);
  }
  if (lines.length) lines.push("");
  // M8: imports and component definitions go at the top, as written.
  for (const src of meta?.imports ?? []) lines.push(src);
  if (meta?.imports?.length) lines.push("");
  for (const src of meta?.components ?? []) lines.push(src, "");
  // A library's classes and colours come back through its import, not as copies.
  const libClasses = new Set(meta?.libClasses ?? []), libColors = new Set(meta?.libColors ?? []);
  const ownColors = Object.entries(colors).filter(([n]) => !libColors.has(n));
  const ownClasses = Object.entries(classes).filter(([n]) => !libClasses.has(n));
  for (const [n, h] of ownColors) lines.push(`color ${n} ${h}`);
  for (const [n, toks] of ownClasses) lines.push(`class ${n} { ${toks} }`);
  if (ownColors.length || ownClasses.length) lines.push("");

  // Blocks (M8): every item a block produced, and whether all of them are still as compiled.
  // Index each folder once. A reordered loop can have all its original hashes but a
  // different drawing order, so check the positions of the rows as well.
  const positions = new Map(), children = new Map(), top = [];
  list.forEach((item, i) => {
    positions.set(item.id, i);
    if (item.id === META_ID) return;
    if (!item.folderId) { top.push(item); return; }
    if (!children.has(item.folderId)) children.set(item.folderId, []);
    children.get(item.folderId).push(item);
  });
  const blockIds = new Map();
  for (const [id, e] of Object.entries(exprs)) if (e.b) (blockIds.get(e.b) ?? blockIds.set(e.b, []).get(e.b)).push(id);
  const intact = new Map();
  for (const [key, ids] of blockIds) {
    const consecutive = key.startsWith("f:") || key.startsWith("m:");
    const start = positions.get(ids[0]);
    intact.set(key, ids.every((id, i) => {
      const pos = positions.get(id);
      if (pos === undefined || (consecutive && pos !== start + i)) return false;
      return exprs[id].ih === itemHash(list[pos]) || (key.startsWith("i:") && changedLocal(exprs[id], list[pos], list));
    }));
  }
  const warned = new Set(), given = new Set();
  const warnOnce = (key, text) => { if (!warned.has(key)) { warned.add(key); warnings.push(text); } };
  const indented = (src, indent) => src.split("\n").map((l) => (l ? indent + l : l));
  /**
   * An item from a block: the block's source the first time (and nothing after) if it's intact,
   * otherwise null so the item is written out plainly. Library items never come back.
   */
  const fromBlock = (item, indent) => {
    const key = exprs[item.id]?.b;
    if (!key) return null;
    if (key.startsWith("lib:")) {
      if (!intact.get(key)) warnOnce(key, `edits to items from '${key.slice(4)}' were dropped; change the library instead`);
      return [];
    }
    const src = meta.blocks?.[key];
    if (src === undefined) return null;
    if (!intact.get(key)) {
      warnOnce(key, key.startsWith("i:")
        ? `'${key.slice(2)}' was edited in Desmos, so it comes back as plain lines instead of its new line`
        : key.startsWith("m:") ? `the macro used on line ${key.slice(2)} was edited in Desmos, so it comes back as its lines`
        : key.startsWith("f:") ? `the for loop on line ${key.slice(2)} was edited in Desmos, so it comes back as its lines`
        : `the if block on line ${key.slice(2)} was edited in Desmos, so it comes back as piecewise lines`);
      return null;
    }
    if (given.has(key)) return [];
    given.add(key);
    return indented(src, indent);
  };

  const comments = (id, indent) => (exprs[id]?.comments ?? []).map((c) => `${indent}// ${c}`);

  const mathOf = (item) => {
    const e = exprs[item.id];
    if (e?.m !== undefined && e.lh === fnv1a(item.latex)) return { math: e.m, checkMath: e.mc ?? e.m, original: true };
    try { const math = tidyMath(latexToText(item.latex)); return { math, checkMath: math, original: false }; }
    catch { warnings.push(`couldn't convert ${item.id}: ${item.latex}`); return { math: `// ${item.latex}`, original: false }; }
  };

  const exprLine = (item, indent) => {
    const e = exprs[item.id];
    const { math, checkMath } = mathOf(item);
    const join = (tail) => {
      const t = (tail ?? "").replace(/(^|\s)\.\s*$/, "").trim(); // a tail left with nothing after its "." says nothing
      return `${indent}${math}${t ? "  " + t : ""}`;
    };
    if (topLevel(checkMath ?? math, "~")) return join(""); // a regression takes no style
    const domain = domainText(item, latexToText);
    ctx.extraRaw = domain ? [domain] : [];
    const actual = styleView(item);

    if (e?.tail !== undefined) {
      // A live patch can refresh the note after a manual edit on another row.
      // Compare against the written tail even if the saved style hash still matches.
      const full = probe(header, `${checkMath} ${e.tc ?? e.tail}`);
      if (full && sameStyle(full, actual, e) && sliderView(full.item.slider) === sliderView(item.slider)
          && domainText(full.item, latexToText) === domain) return join(e.tail);
      // Restyled in Desmos: keep the classes, override only what changed.
      const tags = (e.tags ?? []).map((t) => `.${t}`);
      const base = probe(header, `${checkMath} ${(e.tagsc ?? e.tags ?? []).map((t) => `.${t}`).join(" ")}`.trim());
      const from = base ? styleView(base.item) : {};
      if (!base?.explicitColor) {
        delete from.color; // the probe's rotating default isn't the graph's colour
        if (!full?.explicitColor && automaticColor(e, actual.color)) delete actual.color;
      }
      const over = overrideTokens(from, actual, ctx);
      const style = tags.length ? [...tags, ...over].join(" ") : over.length ? ". " + over.join(" ") : "";
      return join([sliderText(item, latexToText), style].filter(Boolean).join(" "));
    }

    // No metadata: math plus what differs from TMC's defaults. On a TMC++ graph this item was added
    // in Desmos. For a hand-made graph, start explicit and check the whole file below.
    const base = probe("", checkMath);
    const from = base ? styleView(base.item) : {};
    if (meta && automaticColor(e, actual.color)) { delete from.color; delete actual.color; }
    else delete from.color;
    const over = overrideTokens(from, actual, ctx);
    const slider = sliderText(item, latexToText);
    const withStyle = (tokens) => [slider, tokens.length ? ". " + tokens.join(" ") : ""].filter(Boolean).join(" ");
    const tail = withStyle(over);
    if (!found && palette[actual.color?.toLowerCase()] && !actual.colorLatex) {
      const bareTail = withStyle(over.slice(1));
      candidates.push({ line: lines.length, color: actual.color.toLowerCase(), bare: join(bareTail), tail: bareTail });
    }
    if (loopRows && !/["\n]|\d[eE][+-]?\d/.test(math)) {
      loopRows.set(lines.length, { pos: positions.get(item.id), indent, math, tail });
    }
    return join(tail);
  };

  const itemLines = (item, indent) => {
    const block = fromBlock(item, indent);
    if (block) return block;
    const out = comments(item.id, indent);
    if (item.type === "text") out.push(`${indent}${q(item.text ?? "")}`);
    else if (item.type === "expression") {
      if (!(item.latex ?? "").trim()) return out; // an empty row in the Desmos list
      // One value that won't convert (a slider bound, a colour, a click action) must not sink the
      // whole rebuild: keep the math and say what was dropped.
      try { out.push(exprLine(item, indent)); }
      catch (e) {
        warnings.push(`couldn't convert the style of ${item.id}: ${e.message}`);
        out.push(`${indent}${mathOf(item).math}`);
      }
    }
    else if (itemToTmc) {
      // Convert the item on its own: its folder is written around it here, not by the converter.
      const { folderId, ...alone } = item;
      try { out.push(...itemToTmc(alone).split("\n").map((l) => indent + l)); }
      catch (e) {
        warnings.push(`couldn't convert ${item.type} ${item.id}: ${e.message}`);
        out.push(`${indent}// (left out: ${item.type} ${item.id}, which couldn't be converted)`);
      }
    }
    else warnings.push(`skipped a ${item.type} (no converter)`);
    return out;
  };

  for (const item of top) {
    const block = item.type === "folder" ? fromBlock(item, "") : null;
    if (block) {
      // An intact instance: its new line. Lines added to its folder in Desmos follow it.
      lines.push(...block);
      for (const child of children.get(item.id) ?? []) if (!exprs[child.id]?.b) lines.push(...itemLines(child, ""));
      continue;
    }
    if (item.type === "folder") {
      const flags = [item.collapsed && "collapsed", item.hidden && "hidden"].filter(Boolean).join(" ");
      lines.push(...comments(item.id, ""));
      lines.push(`folder ${q(item.title ?? "")}${flags ? " " + flags : ""} {`);
      for (const child of children.get(item.id) ?? []) lines.push(...itemLines(child, "  "));
      lines.push("}", "");
    } else {
      lines.push(...itemLines(item, ""));
    }
  }
  const ticker = state.expressions?.ticker;
  if (ticker?.handlerLatex && meta?.ticker?.lh === fnv1a(`${ticker.handlerLatex}|${ticker.minStepLatex ?? ""}`)) {
    lines.push(meta.ticker.src); // unchanged since compiling: as written
  } else if (ticker?.handlerLatex) {
    const parts = [];
    if (ticker.playing) parts.push("play");
    if (ticker.minStepLatex && ticker.minStepLatex !== "0") parts.push(`${valueText(ticker.minStepLatex, latexToText)}ms`);
    lines.push(`ticker ${tidyMath(latexToText(ticker.handlerLatex))}${parts.length ? " . " + parts.join(" ") : ""}`);
  }
  // Comments whose items were deleted in Desmos.
  const orphans = Object.entries(exprs).filter(([id, e]) => !positions.has(id) && e.comments?.length);
  if (orphans.length) {
    lines.push("", "// orphaned comments (their items were deleted in Desmos)");
    for (const [, e] of orphans) for (const c of e.comments) lines.push(`// ${c}`);
  }
  if (!warnings.length) omitAutomaticColors(lines, candidates, config, loopRows);
  const output = loopRows && !warnings.length ? recoverLoops(lines, loopRows) : lines;
  const source = output.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  return { source: !found && !warnings.length ? plainNames(source) : source, warnings, fromMeta: !!meta };
}
