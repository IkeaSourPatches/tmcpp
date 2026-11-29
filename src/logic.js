// Boolean conditions: `&&` / `and`, `||` / `or`, `!` / `not`. Desmos has none of them, so a
// condition that uses them becomes a 0/1 indicator compared with 1:
//   comparison c  -> {c: 1, 0}
//   a value v     -> {v = 0: 0, 1}         (nonzero is true)
//   A && B        -> I(A) * I(B)
//   A || B        -> sign(I(A) + I(B))
//   !A            -> 1 - I(A)
// Indicators work element by element, so list filters (L[L > 0 && L < 5]) work too.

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

/** The 0/1 indicator of a condition. */
function indicator(s) {
  s = s.trim();
  const or = splitOn(s, "or");
  if (or) return `sign(${or.map(indicator).join(" + ")})`;
  const and = splitOn(s, "and");
  if (and) return and.map((p) => wrap(indicator(p))).join(" * ");
  const n = notOperand(s);
  if (n !== null) return `(1 - ${indicator(n)})`;
  // (A || B): parentheses around logic, not around math.
  if (s.startsWith("(") && closeOf(s, 0) === s.length - 1) {
    const inner = s.slice(1, -1);
    if (hasLogic(inner) || isComparison(inner)) return indicator(inner);
  }
  return isComparison(s) ? `{${s}: 1, 0}` : `{${s} = 0: 0, 1}`;
}

const wrap = (s) => (/^\{.*\}$|^\(.*\)$|^sign\(.*\)$/.test(s) ? s : `(${s})`);

/** A condition, rewritten when it uses logic; plain comparisons are left alone. */
function condition(c) {
  const lead = c.match(/^\s*/)[0], trail = c.match(/\s*$/)[0];
  if (!hasLogic(c)) return c;
  const ind = indicator(c);
  if (ind === `{${c.trim()}: 1, 0}`) return c; // nothing to rewrite after all (|a||b| > 1)
  return `${lead}${ind} = 1${trail}`;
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
