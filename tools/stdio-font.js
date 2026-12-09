#!/usr/bin/env node
// The std/stdio font: each character as strokes (polylines) on a 4 x 6 grid, baseline at y = 0.
// Writes the tables between "// font:start" and "// font:end" in library/std/stdio.tmcpp (and the
// keyboard layout, below):
//   _FX1, _FY1, _FX2, _FY2  every segment of every glyph, in glyph units (a glyph is 1 tall)
//   _FS, _FN                for character code c, its first segment (_FS[c + 1]) and count (_FN[c + 1])
// Printable ASCII (32 to 126) is complete. Run `npm run build:font` after editing a glyph, then build:std.
import { readFileSync, writeFileSync } from "node:fs";

const O = [[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]];
const P = [[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]];
const BOWL = [[4, 3], [3, 4], [1, 4], [0, 3], [0, 1], [1, 0], [3, 0], [4, 1]]; // a, c, d, g, q
const HUMP = [[0, 3], [1, 4], [3, 4], [4, 3], [4, 0]]; // h, n
const dot = (x, y) => [[x - 0.4, y], [x + 0.4, y], [x + 0.4, y + 0.8], [x - 0.4, y + 0.8], [x - 0.4, y]];

export const GLYPHS = {
  A: [[[0, 0], [0, 4], [2, 6], [4, 4], [4, 0]], [[0, 3], [4, 3]]],
  B: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]],
  C: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  D: [[[0, 0], [0, 6], [2, 6], [4, 4], [4, 2], [2, 0], [0, 0]]],
  E: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3], [3, 3]]],
  F: [[[4, 6], [0, 6], [0, 0]], [[0, 3], [3, 3]]],
  G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2, 3]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  I: [[[1, 6], [3, 6]], [[2, 6], [2, 0]], [[1, 0], [3, 0]]],
  J: [[[4, 6], [4, 1], [3, 0], [1, 0], [0, 1]]],
  K: [[[0, 0], [0, 6]], [[4, 6], [0, 2]], [[1, 3], [4, 0]]],
  L: [[[0, 6], [0, 0], [4, 0]]],
  M: [[[0, 0], [0, 6], [2, 3], [4, 6], [4, 0]]],
  N: [[[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [O],
  P: [P],
  Q: [O, [[2, 2], [4, 0]]],
  R: [P, [[2, 3], [4, 0]]],
  S: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]],
  U: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
  V: [[[0, 6], [2, 0], [4, 6]]],
  W: [[[0, 6], [1, 0], [2, 3], [3, 0], [4, 6]]],
  X: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]],
  Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  Z: [[[0, 6], [4, 6], [0, 0], [4, 0]]],
  0: [O, [[0.5, 0.5], [3.5, 5.5]]],
  1: [[[1, 5], [2, 6], [2, 0]], [[1, 0], [3, 0]]],
  2: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]],
  3: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  4: [[[3, 0], [3, 6], [0, 2], [4, 2]]],
  5: [[[4, 6], [0, 6], [0, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  6: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
  7: [[[0, 6], [4, 6], [1, 0]]],
  8: [[[1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3]]],
  9: [[[4, 3], [1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0], [0, 1]]],
  ".": [dot(2, 0)],
  ",": [[[2.4, 0.8], [2.4, 0], [1.6, -1]]],
  ":": [dot(2, 0), dot(2, 3.5)],
  ";": [dot(2, 3.5), [[2.4, 0.8], [2.4, 0], [1.6, -1]]],
  "!": [[[2, 6], [2, 2]], dot(2, 0)],
  "?": [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [2, 3], [2, 2]], dot(2, 0)],
  "-": [[[1, 3], [3, 3]]],
  "+": [[[0.5, 3], [3.5, 3]], [[2, 1.5], [2, 4.5]]],
  "=": [[[0.5, 2], [3.5, 2]], [[0.5, 4], [3.5, 4]]],
  "/": [[[0, 0], [4, 6]]],
  "*": [[[2, 1.5], [2, 4.5]], [[0.7, 2.2], [3.3, 3.8]], [[0.7, 3.8], [3.3, 2.2]]],
  "(": [[[3, 6], [2, 5], [2, 1], [3, 0]]],
  ")": [[[1, 6], [2, 5], [2, 1], [1, 0]]],
  "'": [[[2, 6], [2, 4.5]]],
  '"': [[[1.4, 6], [1.4, 4.5]], [[2.6, 6], [2.6, 4.5]]],
  "_": [[[0, -0.5], [4, -0.5]]],
  "<": [[[4, 5], [0, 3], [4, 1]]],
  ">": [[[0, 5], [4, 3], [0, 1]]],
  "#": [[[1.3, 0], [1.8, 6]], [[2.7, 0], [3.2, 6]], [[0.3, 2], [4, 2]], [[0, 4], [3.7, 4]]],
  "%": [[[0, 0], [4, 6]], dot(0.6, 4.6), dot(3.4, 0.6)],
  "@": [[[3, 1.5], [3, 3.5], [2, 4], [1.5, 4], [1, 3.5], [1, 2], [1.5, 1.5], [3, 1.5], [4, 2.5], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3.5, 0]]],
  $: [[[4, 4.5], [3, 5.5], [1, 5.5], [0, 4.5], [0, 3.8], [1, 3], [3, 3], [4, 2.2], [4, 1.5], [3, 0.5], [1, 0.5], [0, 1.5]], [[2, 6.5], [2, -0.5]]],
  "&": [[[4, 0], [0.5, 4.5], [0.5, 5.3], [1.3, 6], [2.2, 6], [3, 5.3], [3, 4.5], [0, 2], [0, 1], [1, 0], [2.5, 0], [4, 2]]],
  "[": [[[3, 6.5], [1.5, 6.5], [1.5, -0.5], [3, -0.5]]],
  "]": [[[1, 6.5], [2.5, 6.5], [2.5, -0.5], [1, -0.5]]],
  "\\": [[[0, 6], [4, 0]]],
  "^": [[[0.5, 4], [2, 6], [3.5, 4]]],
  "{": [[[3, 6.5], [2, 6], [2, 3.5], [1, 3], [2, 2.5], [2, 0], [3, -0.5]]],
  "}": [[[1, 6.5], [2, 6], [2, 3.5], [3, 3], [2, 2.5], [2, 0], [1, -0.5]]],
  "|": [[[2, 6.5], [2, -1]]],
  "~": [[[0.3, 2.7], [1.2, 3.5], [2.8, 2.5], [3.7, 3.3]]],
  "`": [[[1.5, 6], [2.5, 4.5]]],
  // Control codes 17 and 18 hold arrows, for the keyboard's cursor keys (text never contains them).
  "\u0011": [[[4, 3], [0, 3]], [[1.5, 4.5], [0, 3], [1.5, 1.5]]],
  "\u0012": [[[0, 3], [4, 3]], [[2.5, 4.5], [4, 3], [2.5, 1.5]]],
  // Lower case: x-height 4, ascenders to 6, descenders to -2.
  a: [[[4, 4], [4, 0]], BOWL],
  b: [[[0, 6], [0, 0]], [[0, 3], [1, 4], [3, 4], [4, 3], [4, 1], [3, 0], [1, 0], [0, 1]]],
  c: [BOWL],
  d: [[[4, 6], [4, 0]], BOWL],
  e: [[[0, 2], [4, 2], [4, 3], [3, 4], [1, 4], [0, 3], [0, 1], [1, 0], [3, 0], [4, 1]]],
  f: [[[3.5, 6], [2.5, 6], [1.5, 5], [1.5, 0]], [[0.5, 4], [3, 4]]],
  g: [[[4, 4], [4, -1], [3, -2], [1, -2], [0, -1]], BOWL],
  h: [[[0, 6], [0, 0]], HUMP],
  i: [[[2, 4], [2, 0]], dot(2, 5)],
  j: [[[3, 4], [3, -1], [2, -2], [1, -2], [0, -1]], dot(3, 5)],
  k: [[[0, 6], [0, 0]], [[4, 4], [0, 1.5]], [[1.3, 2.3], [4, 0]]],
  l: [[[1, 6], [2, 6], [2, 1], [3, 0]]],
  m: [[[0, 4], [0, 0]], [[0, 3], [1, 4], [2, 3], [2, 0]], [[2, 3], [3, 4], [4, 3], [4, 0]]],
  n: [[[0, 4], [0, 0]], HUMP],
  o: [[[1, 0], [0, 1], [0, 3], [1, 4], [3, 4], [4, 3], [4, 1], [3, 0], [1, 0]]],
  p: [[[0, 4], [0, -2]], [[0, 3], [1, 4], [3, 4], [4, 3], [4, 1], [3, 0], [1, 0], [0, 1]]],
  q: [[[4, 4], [4, -2]], BOWL],
  r: [[[0, 4], [0, 0]], [[0, 3], [1, 4], [3, 4], [4, 3]]],
  s: [[[4, 3.5], [3, 4], [1, 4], [0, 3.5], [0, 2.5], [1, 2], [3, 2], [4, 1.5], [4, 0.5], [3, 0], [1, 0], [0, 0.5]]],
  t: [[[1.5, 6], [1.5, 1], [2.5, 0], [3.5, 0]], [[0.5, 4], [3.5, 4]]],
  u: [[[0, 4], [0, 1], [1, 0], [3, 0], [4, 1]], [[4, 4], [4, 0]]],
  v: [[[0, 4], [2, 0], [4, 4]]],
  w: [[[0, 4], [1, 0], [2, 2.5], [3, 0], [4, 4]]],
  x: [[[0, 0], [4, 4]], [[0, 4], [4, 0]]],
  y: [[[0, 4], [2, 0]], [[4, 4], [1, -2]]],
  z: [[[0, 4], [4, 4], [0, 0], [4, 0]]],
};

// The keyboard, in key units (a key is 1 square; rows step down by 1). Each key: its label, the
// code a click adds (8 deletes the last character, 10 starts a new line), and its width.
export const ADV = 1, CAP = 0.4; // glyph advance (std/stdio's _ADV) and key-cap letter height
const ROWS = [
  { x: 0, keys: [..."1234567890"] },
  { x: 0.5, keys: [..."QWERTYUIOP"] },
  { x: 0.75, keys: [..."ASDFGHJKL", { label: "DEL", code: 8, w: 1.25 }] },
  { x: 1, keys: [..."ZXCVBNM,.", { label: "ENTER", code: 10, w: 1.5 }] },
  { x: 2.5, keys: [{ label: "SPACE", code: 32, w: 5 }] },
];

/** Key rectangles (top-left KX, KY, width KW, code KC) and cap letters (codes CC at CX, CY, CH tall). */
export function keyboard() {
  const KX = [], KY = [], KW = [], KC = [], CC = [], CX = [], CY = [], CH = [];
  ROWS.forEach((row, r) => {
    let x = row.x;
    for (const k of row.keys) {
      const key = typeof k === "string" ? { label: k, code: k.charCodeAt(0), w: 1 } : k;
      KX.push(x); KY.push(-r); KW.push(key.w); KC.push(key.code);
      // Letters CAP tall, smaller when a long label (ENTER) would not fit inside the key.
      const em = (key.label.length - 1) * ADV + 4 / 6, h = Math.min(CAP, (key.w - 0.4) / em);
      const left = x + (key.w - 0.1) / 2 - (em * h) / 2, bottom = -r - 0.45 - h / 2;
      [...key.label].forEach((c, i) => {
        CC.push(c.charCodeAt(0)); CX.push(+(left + i * ADV * h).toFixed(4)); CY.push(+bottom.toFixed(4)); CH.push(+h.toFixed(4));
      });
      x += key.w;
    }
  });
  return { KX, KY, KW, KC, CC, CX, CY, CH };
}

// The full keyboard: a US layout. Each key is [unshifted, shifted], or a special key with one code
// on both layers (negative codes are commands the component handles itself: Shift, Caps Lock, the
// cursor keys).
const SPECIAL = { TAB: 9, DEL: 8, ENTER: 10, SHIFT: -1, CAPS: -2, LEFT: -3, RIGHT: -4, HOME: -5, END: -6, SPACE: 32 };
const SHOWN = { LEFT: "\u0011", RIGHT: "\u0012" }; // arrow glyphs on the cursor keys
const FULL = [
  { x: 0, keys: ["`~", "1!", "2@", "3#", "4$", "5%", "6^", "7&", "8*", "9(", "0)", "-_", "=+", ["DEL", 1.5]] },
  { x: 0, keys: [["TAB", 1.5], "qQ", "wW", "eE", "rR", "tT", "yY", "uU", "iI", "oO", "pP", "[{", "]}", "\\|"] },
  { x: 0, keys: [["CAPS", 1.75], "aA", "sS", "dD", "fF", "gG", "hH", "jJ", "kK", "lL", ";:", "'\"", ["ENTER", 1.75]] },
  { x: 0, keys: [["SHIFT", 2.25], "zZ", "xX", "cC", "vV", "bB", "nN", "mM", ",<", ".>", "/?", ["SHIFT", 2.25]] },
  { x: 0, keys: [["HOME", 1.5], ["LEFT", 1.5], ["SPACE", 8.5], ["RIGHT", 1.5], ["END", 1.5]] },
];

/** Lay out the letters of one key's label: codes, positions and heights, appended to caps. */
function cap(caps, label, x, r, w) {
  const em = (label.length - 1) * ADV + 4 / 6, h = Math.min(CAP, (w - 0.4) / em);
  const left = x + (w - 0.1) / 2 - (em * h) / 2, bottom = -r - 0.45 - h / 2;
  [...label].forEach((c, i) => {
    caps.C.push(c.charCodeAt(0)); caps.X.push(+(left + i * ADV * h).toFixed(4)); caps.Y.push(+bottom.toFixed(4)); caps.H.push(+h.toFixed(4));
  });
}

/**
 * Keys (KX, KY, KW), their codes unshifted (L) and shifted (U), which are letters (A: Caps Lock
 * changes those), where Shift (S) and Caps (K) are, and four label sets: other keys unshifted and
 * shifted, letters lower and upper case.
 */
export function fullKeyboard() {
  const KX = [], KY = [], KW = [], L = [], U = [], A = [], S = [], K = [];
  const set = () => ({ C: [], X: [], Y: [], H: [] });
  const low = set(), up = set(), letLow = set(), letUp = set();
  FULL.forEach((row, r) => {
    let x = row.x;
    for (const k of row.keys) {
      const [label, w] = Array.isArray(k) ? k : [k, 1];
      KX.push(x); KY.push(-r); KW.push(w);
      if (Array.isArray(k)) {
        L.push(SPECIAL[label]); U.push(SPECIAL[label]); A.push(0);
        if (label === "SHIFT") S.push(KX.length);
        if (label === "CAPS") K.push(KX.length);
        cap(low, SHOWN[label] ?? label, x, r, w); cap(up, SHOWN[label] ?? label, x, r, w);
      } else {
        const letter = /[a-z]/.test(label[0]);
        L.push(label.charCodeAt(0)); U.push(label.charCodeAt(1)); A.push(letter ? 1 : 0);
        cap(letter ? letLow : low, label[0], x, r, w); cap(letter ? letUp : up, label[1], x, r, w);
      }
      x += w;
    }
  });
  return { KX, KY, KW, L, U, A, S, K, low, up, letLow, letUp };
}

/** The tables for every code 0 to 127. */
export function tables() {
  const X1 = [], Y1 = [], X2 = [], Y2 = [], S = [], N = [];
  const r = (v) => Math.round((v / 6) * 1e4) / 1e4; // grid units -> glyph units (cap height 1)
  for (let code = 0; code < 128; code++) {
    const ch = String.fromCharCode(code);
    const strokes = GLYPHS[ch] ?? [];
    S.push(X1.length + 1);
    let n = 0;
    for (const line of strokes) {
      for (let i = 0; i + 1 < line.length; i++) {
        X1.push(r(line[i][0])); Y1.push(r(line[i][1])); X2.push(r(line[i + 1][0])); Y2.push(r(line[i + 1][1]));
        n++;
      }
    }
    N.push(n);
  }
  return { X1, Y1, X2, Y2, S, N };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("stdio-font.js")) {
  const file = new URL("../library/std/stdio.tmcpp", import.meta.url);
  const t = tables(), k = keyboard(), f = fullKeyboard();
  const list = (name, v, note) => `_${name} = [${v.join(", ")}]${note ? `  // ${note}` : ""}`;
  const block = [
    "// font:start (generated by tools/stdio-font.js: edit the glyphs there, then npm run build:font)",
    list("FX1", t.X1, "segment starts and ends, in glyph units"),
    list("FY1", t.Y1, ""),
    list("FX2", t.X2, ""),
    list("FY2", t.Y2, ""),
    list("FS", t.S, "first segment of character code c is _FS[c + 1]"),
    list("FN", t.N, "how many segments it has"),
    list("KX", k.KX, "keyboard: each key's top-left corner and width, in key units, and the code it adds"),
    list("KY", k.KY, ""),
    list("KW", k.KW, ""),
    list("KC", k.KC, ""),
    list("CC", k.CC, "the letters on the keys, and where each one sits"),
    list("CX", k.CX, ""),
    list("CY", k.CY, ""),
    list("CH", k.CH, ""),
    list("QX", f.KX, "the full keyboard: keys, codes unshifted (QL) and shifted (QU), letters (QA), Shift (QS), Caps (QK)"),
    list("QY", f.KY, ""),
    list("QW", f.KW, ""),
    list("QL", f.L, ""),
    list("QU", f.U, ""),
    list("QA", f.A, ""),
    list("QS", f.S, ""),
    list("QK", f.K, ""),
    ...["low", "up", "letLow", "letUp"].flatMap((set, n) => ["C", "X", "Y", "H"].map((c, i) =>
      list(`Q${c}${n + 1}`, f[set][c], i ? "" : ["labels: other keys unshifted", "other keys shifted", "letters lower case", "letters upper case"][n]))),
    "// font:end",
  ].join("\n");
  const src = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const out = src.replace(/\/\/ font:start[\s\S]*?\/\/ font:end/, block);
  if (out === src && !src.includes("// font:start")) throw new Error("stdio.tmcpp has no // font:start ... // font:end block");
  writeFileSync(file, out);
  console.log(`wrote the font into library/std/stdio.tmcpp: ${t.X1.length} segments`);
}
