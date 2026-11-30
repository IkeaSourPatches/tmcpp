// Boolean conditions: `&&` / `and`, `||` / `or`, `!` / `not`.
//
// Desmos has `and` and `or` (\operatorname{and}), but the Text Mode parser we bundle doesn't, so
// the compiler writes them as a placeholder call the parser accepts and restoreLogic() turns it
// back into native LaTeX after parsing (like the Greek placeholders in greek.js):
//   A && B  ->  z_ZLGand({A: 1}, {B: 1}) = 1   ->  A \operatorname{and} B
// Desmos has no `not`: it is pushed inward (De Morgan) and flips comparisons, !(a > 0) -> a <= 0,
// with arithmetic only for = : (1 - {a = b: 1, 0}) = 1. A plain value v used as a condition is
// true when it isn't 0: {v = 0: 0, 1} = 1, and !v is v = 0.

const OPEN = "([{", CLOSE = ")]}";

/** Index just past the string starting at i (s[i] === '"'). */
function skipString(s, i) {
  let j = i + 1;
  while (j < s.length && s[j] !== '"') j += s[j] === "\\" ? 2 : 1;
  return j + 1;
}

/** Index of the bracket closing the one at i, or -1. */
function closeOf(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '"') { j = skipString(s, j) - 1; continue; }
    if (OPEN.includes(s[j])) depth++;
    else if (CLOSE.includes(s[j]) && --depth === 0) return j;
  }
  return -1;
}

const operandEnd = (c) => /[A-Za-z0-9_)\]}.!'|]/.test(c);

/**
 * Split s on a top-level logical operator. kind: "or" | "and". Returns the parts, or null when
 * the operator doesn't occur at the top level. Absolute-value bars are tracked so |a||b| is
 * two bars, not an or.
 */
function splitOn(s, kind) {
  const parts = [];
  let depth = 0, abs = 0, start = 0;
  const sym = kind === "or" ? "||" : "&&";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { i = skipString(s, i) - 1; continue; }
    if (OPEN.includes(c)) { depth++; continue; }
    if (CLOSE.includes(c)) { depth--; continue; }
    if (depth) continue;
    if (s.startsWith(sym, i) && abs === 0) {
      parts.push(s.slice(start, i)); i += 1; start = i + 1; continue;
    }
    if (c === "|") {
      let k = i - 1; while (k >= 0 && s[k] === " ") k--;
      if (abs > 0 && k >= 0 && operandEnd(s[k])) abs--; else abs++;
      continue;
    }
    const word = new RegExp(`^${kind}(?![A-Za-z0-9_])`);
    if (/[A-Za-z]/.test(c) && (i === 0 || !/[A-Za-z0-9_.]/.test(s[i - 1])) && word.test(s.slice(i))) {
      parts.push(s.slice(start, i)); i += kind.length - 1; start = i + 1;
    }
  }
  if (!parts.length) return null;
  parts.push(s.slice(start));
  return parts.map((p) => p.trim());
}

/** A prefix not: `!x` (not `n!` or `!=`) or `not x`. Returns the operand, or null. */
function notOperand(s) {
  if (/^!(?!=)/.test(s)) return s.slice(1).trim();
  const m = /^not(?![A-Za-z0-9_])\s*/.exec(s);
  return m ? s.slice(m[0].length) : null;
}

/** Whether s has any logical operator worth rewriting (outside strings). */
export function hasLogic(s) {
  const bare = s.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  return /&&|\|\||(^|[^A-Za-z0-9_.])(and|or|not)(?![A-Za-z0-9_])|(^|[^A-Za-z0-9_)\]}.!'\s]|^)\s*!(?!=)/.test(bare);
}

/** Whether s, at the top level, is a comparison. */
function isComparison(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { i = skipString(s, i) - 1; continue; }
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (!depth && /[<>=]/.test(c) && s[i - 1] !== "-" && s[i + 1] !== ">") return true;
  }
  return false;
}

/** The one top-level comparison operator of s: { at, op }, or null (none, or a double inequality). */
function relation(s) {
  let depth = 0, found = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { i = skipString(s, i) - 1; continue; }
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (!depth && /[<>=]/.test(c) && s[i - 1] !== "-" && s[i + 1] !== ">") {
      if (found) return null;
      const op = /^(<=|>=|<|>|=)/.exec(s.slice(i))[0];
      found = { at: i, op };
      i += op.length - 1;
    }
  }
  return found;
}
const FLIP = { "<": ">=", ">": "<=", "<=": ">", ">=": "<" };

/**
 * A condition the parser accepts (a comparison), with and/or as placeholders. neg: the condition
 * is negated; Desmos has no `not`, so it is pushed inward (De Morgan) down to the comparisons,
 * which flip (a > 0 -> a <= 0). Only = and double inequalities need arithmetic: (1 - {c: 1, 0}) = 1.
 */
function cond(s, neg = false) {
  s = s.trim();
  for (const op of ["or", "and"]) {
    const parts = splitOn(s, op);
    if (parts) {
      const join = neg ? (op === "or" ? "and" : "or") : op;
      return parts.map((p) => cond(p, neg)).reduce((a, b) => `z_ZLG${join}({${a}: 1}, {${b}: 1}) = 1`);
    }
  }
  const n = notOperand(s);
  if (n !== null) return cond(n, !neg);
  // (A || B): parentheses around logic, not around math.
  if (s.startsWith("(") && closeOf(s, 0) === s.length - 1) {
    const inner = s.slice(1, -1);
    if (hasLogic(inner) || isComparison(inner)) return cond(inner, neg);
  }
  if (!isComparison(s)) return neg ? `${s} = 0` : `{${s} = 0: 0, 1} = 1`; // a value: true unless 0
  if (!neg) return s;
  const r = relation(s);
  if (r && FLIP[r.op]) return `${s.slice(0, r.at).trimEnd()} ${FLIP[r.op]} ${s.slice(r.at + r.op.length).trimStart()}`;
  return `(1 - {${s}: 1, 0}) = 1`;
}

/** A condition, rewritten when it uses logic; plain comparisons are left alone. */
function condition(c) {
  if (!hasLogic(c)) return c;
  const out = cond(c);
  if (out === c.trim()) return c; // nothing to rewrite after all (|a||b| > 1)
  const lead = c.match(/^\s*/)[0], trail = c.match(/\s*$/)[0];
  return `${lead}${out}${trail}`;
}

/** Split on top-level commas. */
function commas(s) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { i = skipString(s, i) - 1; continue; }
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (c === "," && !depth) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out;
}

/** Index of the first top-level ":" in s, or -1. */
function topColon(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { i = skipString(s, i) - 1; continue; }
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (c === ":" && !depth) return i;
  }
  return -1;
}

/**
 * Rewrite the conditions of piecewise braces ({cond: v, ...}) and list filters (L[cond]) that use
 * logical operators. Everything else is returned unchanged.
 */
export function rewriteLogic(math) {
  if (!hasLogic(math)) return math;
  let out = "";
  for (let i = 0; i < math.length; i++) {
    const c = math[i];
    if (c === '"') { const j = skipString(math, i); out += math.slice(i, j); i = j - 1; continue; }
    if (c !== "{" && c !== "[") { out += c; continue; }
    const end = closeOf(math, i);
    if (end === -1) { out += math.slice(i); break; }
    const inner = math.slice(i + 1, end);
    if (c === "{") {
      out += "{" + commas(inner).map((branch) => {
        const at = topColon(branch);
        return at === -1 ? rewriteLogic(branch) : condition(rewriteLogic(branch.slice(0, at))) + ":" + rewriteLogic(branch.slice(at + 1));
      }).join(",") + "}";
    } else {
      // L[cond]: a filter has one top-level item; a list literal [a, b] is left alone.
      const parts = commas(inner), before = out.trimEnd().at(-1) ?? "";
      const filter = parts.length === 1 && !/\.\.\./.test(inner) && /[A-Za-z0-9_)\]]/.test(before);
      out += "[" + (filter ? condition(rewriteLogic(inner)) : parts.map(rewriteLogic).join(",")) + "]";
    }
    i = end;
  }
  return out;
}

// ---------- after parsing: placeholders -> \operatorname{and} / \operatorname{or} ----------

const LG = /z_\{ZLG(and|or)\}(?:\\cdot)?\s*\\left\(/;

/** Index just past the \right) matching the \left( that ends at `from`. */
function latexClose(s, from) {
  let depth = 1;
  for (let i = from; i < s.length; i++) {
    if (s.startsWith("\\left", i)) { depth++; i += 4; }
    else if (s.startsWith("\\right", i)) { if (--depth === 0) return i + 7; i += 5; }
  }
  return -1;
}

/** Top-level comma split of LaTeX (depth from \left/\right and braces). */
function latexArgs(s) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith("\\left", i)) { depth++; i += 5; }
    else if (s.startsWith("\\right", i)) { depth--; i += 6; }
    else if (s[i] === "{") depth++;
    else if (s[i] === "}") depth--;
    else if (s[i] === "," && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out;
}

/** One placeholder argument, \left\{COND:1\right\} -> { op, latex } of COND, restored. */
function restoreArg(arg) {
  const m = /^\s*\\left\\\{([\s\S]*?)(?::1)?\\right\\\}\s*$/.exec(arg); // {COND: 1} or Text Mode's {COND}
  if (!m) return null;
  const inner = m[1].trim(), head = LG.exec(inner);
  return { op: head && head.index === 0 ? head[1] : null, latex: restoreLogic(inner) };
}

/** Replace logic placeholders in a LaTeX string with Desmos's own `and` / `or`. */
export function restoreLogic(s) {
  if (typeof s !== "string" || !s.includes("ZLG")) return s;
  let out = "", rest = s;
  for (let guard = 0; guard < 1000; guard++) {
    const m = LG.exec(rest);
    if (!m) break;
    const close = latexClose(rest, m.index + m[0].length);
    const eq = close === -1 ? null : /^\s*=\s*1(?![0-9.])/.exec(rest.slice(close));
    const args = close === -1 ? [] : latexArgs(rest.slice(m.index + m[0].length, close - 7)).map(restoreArg);
    if (!eq || args.length !== 2 || args.includes(null)) { out += rest.slice(0, m.index + m[0].length); rest = rest.slice(m.index + m[0].length); continue; }
    const op = m[1];
    const side = (a) => (a.op && a.op !== op ? `\\left(${a.latex}\\right)` : a.latex);
    out += rest.slice(0, m.index) + `${side(args[0])}\\operatorname{${op}}${side(args[1])}`;
    rest = rest.slice(close + eq[0].length);
  }
  return out + rest;
}
