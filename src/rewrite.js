// Math rewrites that keep TMC++ code natural while producing something Desmos accepts.

const OPEN = "([{", CLOSE = ")]}";

/** Split at top-level comparison operators (<, <=, >, >=), skipping brackets, strings and ->. */
export function splitComparisons(s) {
  const parts = [], ops = [];
  let depth = 0, inStr = false, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && inStr) { i++; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (depth === 0 && (c === "<" || c === ">")) {
      if (c === ">" && s[i - 1] === "-") continue; // -> update rule
      const op = s[i + 1] === "=" ? c + "=" : c;
      parts.push(s.slice(start, i).trim());
      ops.push(op);
      i += op.length - 1;
      start = i + 1;
    }
  }
  parts.push(s.slice(start).trim());
  return { parts, ops };
}

const wrap = (e) => (/^-?[\w.]+$/.test(e) ? e : `(${e})`);

/**
 * Desmos only draws "solved" double inequalities (middle term x or y).
 * Rewrite a < f < b  ->  max(a - f, f - b) < 0   (and the > direction likewise).
 * Returns { math, note } where note explains a rewrite, or { error }.
 */
export function rewriteDoubleInequality(math) {
  const { parts, ops } = splitComparisons(math);
  if (ops.length !== 2) return { math };
  const [lo, mid, hi] = parts;
  if (/^[xy]$/.test(mid)) return { math }; // solved: Desmos handles it
  const up = ops.every((o) => o[0] === "<"), down = ops.every((o) => o[0] === ">");
  if (!up && !down) return { error: "A double inequality must point one way (a < f < b or a > f > b)" };
  const m = wrap(mid);
  const [a, b] = up ? [wrap(lo), wrap(hi)] : [wrap(hi), wrap(lo)];
  const strict = ops.some((o) => o.length === 1) ? "<" : "<=";
  return { math: `max(${a} - ${m}, ${m} - ${b}) ${strict} 0`, note: "double inequality drawn as max(...) < 0" };
}

const DVAR = "(?:alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|rho|sigma|tau|upsilon|phi|chi|psi|omega|[A-Za-z])";

/**
 * Derivative shorthands Desmos and Text Mode don't take as written:
 * - d/dx, (d/dx), d/dtheta: Text Mode needs (d/d x), and dx alone would be renamed to d_x.
 * - df/dx and d/dx f, for a function f defined in the file: ((d/d x) f(x)), bracketed because
 *   Text Mode's (d/d x) takes everything after it. Not when df is a variable (vars).
 * - a bare f' (or f''): Desmos needs an argument, so it becomes f'(x), or f'(t) inside a
 *   definition with one parameter t, like g(t) = f'.
 * Strings are left alone. defs: functions defined in the file (see functionDefs); vars: names
 * defined as plain variables.
 */
export function rewriteDerivatives(math, defs, vars = new Set()) {
  if (!/d[A-Za-z0-9_]*\s*\/\s*d|'/.test(math)) return math;
  const own = /^\s*[A-Za-z][A-Za-z0-9_]*\(\s*([A-Za-z][A-Za-z0-9_]*)\s*\)\s*=(?!=)/.exec(math)?.[1] ?? "x";
  const dd = new RegExp(`(^|[^A-Za-z0-9_.])(\\(\\s*)?d\\s*/\\s*d\\s*(${DVAR})(?![A-Za-z0-9_])(\\s*\\))?`, "g");
  const prime = /(^|[^A-Za-z0-9_.])([A-Za-z][A-Za-z0-9_]*)('+)(?!\s*\()/g;
  // df/dx -> (d/d x) f(x), and d/dx f -> (d/d x) f(x): only for functions defined in the file, so a
  // variable df divided by dx keeps its meaning.
  const dfdx = new RegExp(`(^|[^A-Za-z0-9_.])d([A-Za-z][A-Za-z0-9_]*)\\s*/\\s*d\\s*(${DVAR})(?![A-Za-z0-9_])`, "g");
  const after = /\(d\/d ([A-Za-z]+)\)(\s*)([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_('])/g;
  return math.split(/("(?:[^"\\]|\\.)*")/).map((part, i) => i % 2 ? part : part
    .replace(dfdx, (all, pre, name, v) => (defs.has(name) && !vars.has(`d${name}`) ? `${pre}((d/d ${v}) ${name}(${v}))` : all))
    .replace(dd, (all, pre, open, v, close) => (open && !close) || (close && !open) ? all : `${pre}(d/d ${v})`)
    .replace(after, (all, v, gap, name) => (defs.has(name) ? `((d/d ${v})${gap || " "}${name}(${v}))` : all))
    .replace(prime, (all, pre, name, marks) => (defs.has(name) ? `${pre}${name}${marks}(${own})` : all))
  ).join("");
}

/** Top-level index of the word `word` in s (not inside brackets or strings), or -1. */
function topWord(s, word) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { i++; while (i < s.length && s[i] !== '"') i += s[i] === "\\" ? 2 : 1; continue; }
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (!depth && s.startsWith(word, i) && !/[A-Za-z0-9_]/.test(s[i - 1] ?? "") && !/[A-Za-z0-9_]/.test(s[i + word.length] ?? "")) return i;
  }
  return -1;
}

/**
 * sum(n^2 from n = 1 to 5), product(k from k = 1 to n), integral(t^2 from t = 0 to x): the body
 * first, its scope closed by the parentheses. Text Mode writes these sum n=(1...5) n^2, so they
 * become (sum n=(1...5) (n^2)), bracketed so the scope is the one written. Bounds take `to` or `...`.
 * int is short for integral, and an integral can name its variable with a trailing dx:
 * int(x^2 dx from 0 to 3).
 * A call without a top-level `from` is left alone. Returns { math, error }.
 */
export function rewriteBigOps(math) {
  if (!/\b(?:sum|product|integral|int)\s*\(/.test(math) || !/\bfrom\b/.test(math)) return { math };
  const head = /(^|[^A-Za-z0-9_.])(sum|product|integral|int)\s*\(/g;
  let s = math;
  for (let guard = 0; guard < 50; guard++) {
    // The last match first, so a sum inside another sum's body is rewritten before its outer one.
    const all = [...s.matchAll(head)].filter((m) => {
      const open = m.index + m[0].length - 1, close = closeParen(s, open);
      return close > 0 && topWord(s.slice(open + 1, close), "from") !== -1;
    });
    const m = all.at(-1);
    if (!m) break;
    const open = m.index + m[0].length - 1, close = closeParen(s, open);
    const inner = s.slice(open + 1, close), at = topWord(inner, "from");
    const op = m[2] === "int" ? "integral" : m[2];
    let body = inner.slice(0, at).trim();
    const range = inner.slice(at + 4).trim();
    let r = /^([A-Za-z][A-Za-z0-9_]*)\s*=\s*([\s\S]+)$/.exec(range);
    // integral(x^2 dx from 0 to 3): the variable comes from the trailing dx, as in maths.
    const dx = op === "integral" && !r ? new RegExp(`^([\\s\\S]*?)\\s*\\bd(${DVAR})$`).exec(body) : null;
    if (dx) { body = dx[1].trim().replace(/\s*\*$/, ""); r = [range, dx[2], range]; } // x*dx too
    const to = r ? topWord(r[2], "to") : -1;
    const dots = r && to === -1 ? r[2].indexOf("...") : -1;
    if (!body || !r || (to === -1 && dots === -1)) {
      return { math, error: op === "integral"
        ? `${m[2]}(... from ...) needs a variable and bounds, like ${m[2]}(x^2 dx from 0 to 3) or ${m[2]}(t^2 from t = 0 to x)`
        : `${m[2]}(... from ...) needs a variable and bounds, like ${m[2]}(n^2 from n = 1 to 5)` };
    }
    const lo = (to !== -1 ? r[2].slice(0, to) : r[2].slice(0, dots)).trim();
    const hi = (to !== -1 ? r[2].slice(to + 2) : r[2].slice(dots + 3)).trim();
    s = `${s.slice(0, m.index + m[1].length)}(${op} ${r[1]}=(${lo}...${hi}) (${body}))${s.slice(close + 1)}`;
  }
  return { math: s };
}

/** Where the bracket group around `at` ends (at its closer), or the end of s. */
function groupEnd(s, at) {
  let depth = 0;
  for (let i = at; i < s.length; i++) {
    if (OPEN.includes(s[i])) depth++;
    else if (CLOSE.includes(s[i])) { if (depth === 0) return i; depth--; }
  }
  return s.length;
}
/** Where the bracket group around `at` starts (just after its opener), or 0. */
function groupStart(s, at) {
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    if (CLOSE.includes(s[i])) depth++;
    else if (OPEN.includes(s[i])) { if (depth === 0) return i + 1; depth--; }
  }
  return 0;
}
/** Replace the token `name` with `to` in s[from, to), not after a single dot (P.x). */
function renameRange(s, from, end, name, to) {
  const word = new RegExp(`(^|[^A-Za-z0-9_.]|\\.\\.\\.)${name}(?![A-Za-z0-9_])`, "g");
  return s.slice(0, from) + s.slice(from, end).replace(word, (all, pre) => pre + to) + s.slice(end);
}
const hasToken = (s, name) => new RegExp(`(^|[^A-Za-z0-9_.]|\\.\\.\\.)${name}(?![A-Za-z0-9_])`).test(s);

/**
 * Desmos refuses a sum, product, integral or comprehension variable that shares its name with a
 * parameter of the function it is in (f(n) = sum n=(1...n) n: "You can't use 'n' as an index
 * because it's already defined"), or that its own bounds use. The meaning is clear, so the bound
 * variable is renamed in its own scope: f(n) = sum n_sum1=(1...n) n_sum1.
 */
export function renameClashingBinders(math) {
  if (!/\b(?:sum|product|integral|for)\b/.test(math)) return math;
  const head = /^\s*[A-Za-z][A-Za-z0-9_]*\(([^()]*)\)\s*=(?!=)/.exec(math);
  const params = new Set(head ? head[1].split(",").map((p) => p.trim()).filter(Boolean) : []);
  let s = math, count = 0;
  for (let guard = 0; guard < 50; guard++) {
    let changed = false;
    for (const m of s.matchAll(/\b(sum|product|integral)\s+([A-Za-z][A-Za-z0-9_]*)\s*=\s*\(/g)) {
      const open = m.index + m[0].length - 1, close = closeParen(s, open);
      if (close < 0) continue;
      const name = m[2];
      if (!params.has(name) && !hasToken(s.slice(open + 1, close), name)) continue;
      const to = `${name}_${m[1].slice(0, 3)}${++count}`;
      const at = m.index + m[0].indexOf(name, m[1].length);
      s = renameRange(s, close + 1, groupEnd(s, close + 1), name, to);
      s = s.slice(0, at) + to + s.slice(at + name.length);
      changed = true;
      break;
    }
    if (changed) continue;
    for (const m of s.matchAll(/\bfor\s+([A-Za-z][A-Za-z0-9_]*)\s*=/g)) {
      const name = m[1];
      if (!params.has(name)) continue;
      const to = `${name}_for${++count}`;
      const start = groupStart(s, m.index), at = m.index + m[0].indexOf(name, 3);
      s = s.slice(0, at) + to + s.slice(at + name.length);
      s = renameRange(s, start, m.index, name, to);
      changed = true;
      break;
    }
    if (!changed) break;
  }
  return s;
}

// C's escapes. \f (form feed) clears: print shows only what comes after the last one.
const ESCAPES = { n: 10, t: 9, r: 13, v: 11, f: 12, b: 8, a: 7, '"': 34, "'": 39, "?": 63, "\\": 92, 0: 0 };

/**
 * codes("HI") -> [72, 73]: a string's character codes, worked out when compiling, since Desmos has
 * no strings. Escapes are C's: \n \t \r \v \f \b \a \" \' \? \\ \0 and \xHH (hex). codes("") is
 * the empty list []. Returns { math, error }.
 */
export function rewriteCodes(math) {
  if (!/\bcodes\s*\(\s*"/.test(math)) return { math };
  let error;
  const out = math.replace(/(^|[^A-Za-z0-9_.])codes\s*\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g, (all, pre, body) => {
    const list = [];
    for (let i = 0; i < body.length; i++) {
      if (body[i] !== "\\") { list.push(body.codePointAt(i)); if (body.codePointAt(i) > 0xffff) i++; continue; }
      const e = body[++i];
      const hex = e === "x" ? /^[0-9A-Fa-f]{1,2}/.exec(body.slice(i + 1)) : null;
      if (hex) { list.push(parseInt(hex[0], 16)); i += hex[0].length; continue; }
      if (!(e in ESCAPES)) error ??= `Unknown escape \\${e} in codes(): use \\n \\t \\r \\v \\f \\b \\a \\" \\' \\? \\\\ \\0 or \\xHH`;
      list.push(ESCAPES[e] ?? e.charCodeAt(0));
    }
    return `${pre}[${list.join(", ")}]`;
  });
  return error ? { math, error } : { math: out };
}

/** Collect functions defined as name(args) = ..., keyed by name, first definition wins. */
export function functionDefs(statements) {
  const defs = new Map();
  for (const st of statements) {
    const m = st.text.match(/^([A-Za-z][A-Za-z0-9_]*)\(([^()]*)\)\s*=(?!=)/);
    if (m && !defs.has(m[1])) defs.set(m[1], st.line);
  }
  return defs;
}

/**
 * `q(x,y) = [0.5, 0.6]` after q is defined is read by Desmos as a second definition of q.
 * Rewrite it to `q(x,y) - ([0.5, 0.6]) = 0` so it draws the level curves.
 */
export function rewriteRedefinition(math, line, defs) {
  const m = math.match(/^([A-Za-z][A-Za-z0-9_]*)\(([^()]*)\)\s*=(?!=)(.*)$/);
  if (!m || !defs.has(m[1]) || defs.get(m[1]) === line) return { math };
  return {
    math: `${m[1]}(${m[2]}) - (${m[3].trim()}) = 0`,
    note: `${m[1]} is defined on line ${defs.get(m[1])}, so this is drawn as the curve ${m[1]}(${m[2]}) = ... instead of redefining it`,
  };
}

/** Split a call's argument text on top-level commas. */
function splitArgs(s) {
  const out = [];
  let depth = 0, inStr = false, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && inStr) { i++; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (c === "," && depth === 0) { out.push(s.slice(start, i).trim()); start = i + 1; }
  }
  out.push(s.slice(start).trim());
  return out.filter((a) => a !== "");
}

/** If `s` is exactly name(...), return the inside of the parentheses. */
function callBody(s, name) {
  if (!s.startsWith(name + "(") || !s.endsWith(")")) return null;
  let depth = 0;
  for (let i = name.length; i < s.length; i++) {
    if (OPEN.includes(s[i])) depth++;
    else if (CLOSE.includes(s[i])) depth--;
    if (depth === 0 && i < s.length - 1) return null; // the call closes before the end
  }
  return s.slice(name.length + 1, -1);
}

/**
 * Desmos's graphing calculator has no segment() (only the Geometry calculator does), so:
 *   segment(A, B)  ->  (1 - t) * (A) + t * (B)          A, B: points or lists of points
 *   path(P)        ->  segments joining P's points in order
 * Returns { math } or { error }.
 */
export function rewriteSegments(math) {
  const seg = callBody(math, "segment");
  const path = seg === null ? callBody(math, "path") : null;
  if (seg === null && path === null) return { math };
  const args = splitArgs(seg ?? path);
  const usesT = args.some((a) => /(^|[^A-Za-z0-9_.])t([^A-Za-z0-9_]|$)/.test(a));
  if (usesT) return { error: `${seg !== null ? "segment" : "path"}() uses t to draw the line, so its points can't use t` };
  if (seg !== null) {
    if (args.length !== 2) return { error: "segment() takes two points (or two lists of points): segment(A, B)" };
    return { math: `(1 - t) * (${args[0]}) + t * (${args[1]})` };
  }
  if (args.length !== 1) return { error: "path() takes one list of points: path([(0,0), (1,2), (2,0)])" };
  const P = /^[A-Za-z][A-Za-z0-9_]*$/.test(args[0]) ? args[0] : `(${args[0]})`;
  return { math: `(1 - t) * (${P}[1...length(${P}) - 1]) + t * (${P}[2...length(${P})])` };
}

/** Index of the bracket that closes the one opening at `open` (strings skipped), or -1. */
function closeOf(s, open) {
  let depth = 0, inStr = false;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c) && --depth === 0) return i;
  }
  return -1;
}
function openOf(s, close) {
  let depth = 0;
  for (let i = close; i >= 0; i--) {
    if (CLOSE.includes(s[i])) depth++;
    else if (OPEN.includes(s[i]) && --depth === 0) return i;
  }
  return -1;
}
/** Is there a ':' at the top level of this group's inside? (Then it's a piecewise, not a restriction.) */
function hasTopColon(inner) {
  let depth = 0;
  for (const c of inner) {
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (c === ":" && depth === 0) return true;
  }
  return false;
}
/** Position just after the top-level relation (=, <, >, <=, >=; not ->), or 0 if there is none. */
function afterRelation(s) {
  let depth = 0, inStr = false, at = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (depth === 0 && "=<>".includes(c) && !(c === ">" && s[i - 1] === "-")) {
      at = s[i + 1] === "=" ? i + 2 : i + 1;
      if (s[i + 1] === "=") i++;
    }
  }
  return at;
}

/**
 * Desmos restrictions: `y = 2x {0 < x < 1}` (one or more {condition} groups after the math).
 * The parser we ship can't read them, so they become a piecewise around the right-hand side:
 *   y = {0 < x < 1: 2x}      x^2 + y^2 < {y > 0: {x > 0: 4}}      (P) {t > 0} -> {t > 0: P}
 * When a condition is false the side is undefined, so nothing is drawn there, exactly as before.
 */
export function rewriteRestrictions(math) {
  let s = math.trimEnd();
  const conds = [];
  while (s.endsWith("}")) {
    const open = openOf(s, s.length - 1);
    if (open <= 0) break;
    const inner = s.slice(open + 1, -1);
    const before = s.slice(0, open).trimEnd();
    if (hasTopColon(inner) || !/[\w)\]}.]$/.test(before)) break; // a piecewise value, not a restriction
    if (/[A-Za-z]_$/.test(before) && /^[A-Za-z0-9]+$/.test(inner)) break; // a subscript, a_{xy}
    conds.unshift(inner.trim());
    s = before;
  }
  if (!conds.length) return { math };
  const at = afterRelation(s);
  const head = s.slice(0, at), body = s.slice(at).trim();
  const wrapped = conds.reduceRight((v, c) => `{${c}: ${v}}`, body);
  return { math: at ? `${head.trimEnd()} ${wrapped}` : wrapped };
}

/**
 * Desmos lets a list comprehension go without brackets: `L = f(i) for i = [1...5]` or as a call
 * argument, `join(g(a) for a = [1, 2])`. The parser needs `[f(i) for i = [1...5]]`, so add them.
 */
export function bracketComprehensions(math) {
  let s = math;
  for (let guard = 0; guard < 50; guard++) {
    // Find a ` for ` whose innermost enclosing bracket is not `[`.
    let depth = 0, inStr = false, found = -1;
    const stack = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (OPEN.includes(c)) stack.push(i);
      else if (CLOSE.includes(c)) stack.pop();
      else if (/\s/.test(c) && s.startsWith("for ", i + 1) && s[stack.at(-1)] !== "[") { found = i; break; }
    }
    if (found === -1) return s;
    const encl = stack.at(-1);
    let start, end;
    if (encl === undefined) { start = afterRelation(s.slice(0, found)); end = s.length; }
    else {
      end = closeOf(s, encl);
      start = encl + 1;
      // The comprehension is one argument: it starts after the last top-level comma before `for`.
      let d = 0;
      for (let i = found; i > encl; i--) {
        if (CLOSE.includes(s[i])) d++;
        else if (OPEN.includes(s[i])) d--;
        else if (s[i] === "," && d === 0) { start = i + 1; break; }
      }
    }
    const piece = s.slice(start, end);
    const lead = piece.match(/^\s*/)[0];
    s = `${s.slice(0, start)}${lead}[${piece.trim()}]${s.slice(end)}`;
  }
  return s;
}

// ---------- static checks on the finished TMC (names are Desmos names by now) ----------

const RESERVED_PARAMS = new Set(["e", "pi", "tau", "infinity", "infty", "index", "dt"]);
const NAME = "[A-Za-z](?:_\\{?[A-Za-z0-9]+\\}?|[A-Za-z0-9]*)";

/** Matching ")" for the "(" at `open`, skipping strings. */
function closeParen(s, open) {
  let depth = 0, inStr = false;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && inStr) { i++; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c) && --depth === 0) return i;
  }
  return -1;
}

/**
 * Problems Desmos would show as errors that the Text Mode parser accepts: calling a function
 * with the wrong number of arguments, and naming a parameter after a constant (e, pi, tau).
 * lines: the TMC statements. Returns [{ index, message }] with index into lines.
 */
export function checkCalls(lines) {
  const problems = [];
  const head = new RegExp(`^(${NAME})\\(([^()]*)\\)\\s*=(?!=)`);
  const arity = new Map();
  lines.forEach((l, index) => {
    const m = l.match(head);
    if (!m) return;
    const params = splitArgs(m[2]);
    if (!arity.has(m[1])) arity.set(m[1], params.length);
    for (const p of params) {
      if (RESERVED_PARAMS.has(p)) problems.push({ index, message: `'${p}' can't be a parameter of ${m[1]}: Desmos already defines it. Use another name` });
    }
  });
  if (!arity.size) return problems;
  const call = new RegExp(`(^|[^A-Za-z0-9_.\\\\{])(${NAME})\\(`, "g");
  lines.forEach((l, index) => {
    // Skip the definition's own head, and strings (labels, notes).
    const m = l.match(head);
    const body = m ? l.slice(m[0].length) : l;
    for (const c of body.matchAll(call)) {
      const name = c[2];
      if (!arity.has(name)) continue;
      const open = c.index + c[0].length - 1;
      if (quoteOpen(body.slice(0, open))) continue;
      const close = closeParen(body, open);
      if (close < 0) continue;
      const got = splitArgs(body.slice(open + 1, close)).length, want = arity.get(name);
      if (got !== want) problems.push({ index, message: `${name} takes ${want} argument${want === 1 ? "" : "s"}, but this call gives ${got}` });
    }
  });
  return problems;
}

/**
 * Names defined more than once. Desmos rejects every definition of such a name ("You've defined
 * 'R' in more than one place"), and everything that uses it breaks too, so one duplicate can
 * blank a whole graph. x, y, r and theta are graph variables (y = x and y = 2x are two curves).
 * lines: the TMC statements. Returns [{ index, name, first }] for each repeat, with first the
 * index of the first definition.
 */
export function checkDefinitions(lines) {
  const head = new RegExp(`^\\s*(${NAME})\\s*(?:\\([^()]*\\))?\\s*=(?!=)`);
  const graphVars = new Set(["x", "y", "r", "theta"]);
  const seen = new Map(), problems = [];
  lines.forEach((l, index) => {
    const m = l.match(head);
    if (!m) return;
    const name = m[1].replace(/[{}]/g, "");
    if (graphVars.has(name)) return;
    if (seen.has(name)) problems.push({ index, name, first: seen.get(name) });
    else seen.set(name, index);
  });
  return problems;
}

function quoteOpen(text) {
  let open = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") { i++; continue; }
    if (text[i] === '"') open = !open;
  }
  return open;
}
