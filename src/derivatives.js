// Where each derivative in TMC++ source applies, for the editor to highlight: Text Mode's d/dx
// takes everything after it (d/dx f(x) + 1 differentiates f(x) + 1), while the shorthands df/dx
// and d/dx f cover f alone (see rewriteDerivatives in rewrite.js). Positions are offsets in text.

const GREEK = "alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|rho|sigma|tau|upsilon|phi|chi|psi|omega";
const VAR = `(?:${GREEK}|[A-Za-z])`;
const OPEN = "([{", CLOSE = ")]}";

/** Functions (name(args) = ...) and plain variables (name = ...) defined in the text. */
function names(text) {
  const fns = new Set(), vars = new Set();
  for (const line of text.split("\n")) {
    const f = /^\s*(?:let\s+|local\s+)?([A-Za-z][A-Za-z0-9_]*)\(([^()]*)\)\s*=(?!=)/.exec(line);
    if (f) { fns.add(f[1]); continue; }
    const v = /^\s*(?:let\s+|local\s+)?([A-Za-z][A-Za-z0-9_]*)\s*=(?!=)/.exec(line);
    if (v) vars.add(v[1]);
  }
  return { fns, vars };
}

/** Offset where code ends on this line: before a // comment outside strings. */
function codeEnd(line) {
  let inStr = false;
  for (let i = 0; i < line.length; i++) {
    if (inStr) { if (line[i] === "\\") i++; else if (line[i] === '"') inStr = false; continue; }
    if (line[i] === '"') inStr = true;
    else if (line[i] === "/" && line[i + 1] === "/") return i;
  }
  return line.length;
}

/** Where the operand starting at `from` ends: the end of the expression it sits in. */
function bodyEnd(line, from, end) {
  let depth = 0, inStr = false;
  for (let i = from; i < end; i++) {
    const c = line[i];
    if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (depth === 0) {
      if (",;:".includes(c) || CLOSE.includes(c)) return i;
      if ((c === "=" || c === "<" || c === ">") && line[i - 1] !== "-") return i;
      if (c === "-" && line[i + 1] === ">") return i;
      if (c === "{") return i; // a restriction
      if (/\s/.test(c) && /^\s+(?:[.#][A-Za-z_]|@\{)/.test(line.slice(i))) return i; // the style tail
    }
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
  }
  return end;
}

/**
 * [{ op: [from, to], body: [from, to] | null, v, what }]: op is the derivative operator, body what
 * it differentiates (null when op and operand are one token, df/dx), v the variable, and what a
 * one-line description for a tooltip.
 */
export function derivativeSpans(text) {
  const { fns, vars } = names(text);
  const out = [];
  let offset = 0;
  for (const line of text.split("\n")) {
    const end = codeEnd(line);
    const code = line.slice(0, end).replace(/"(?:[^"\\]|\\.)*"/g, (s) => " ".repeat(s.length)); // no matches in strings
    // df/dx: one token, f alone.
    for (const m of code.matchAll(new RegExp(`(^|[^A-Za-z0-9_.])d([A-Za-z][A-Za-z0-9_]*)\\s*/\\s*d\\s*(${VAR})(?![A-Za-z0-9_])`, "g"))) {
      if (!fns.has(m[2]) || vars.has(`d${m[2]}`)) continue;
      const from = m.index + m[1].length;
      out.push({ op: [offset + from, offset + m.index + m[0].length], body: null, v: m[3], what: `derivative of ${m[2]}(${m[3]}) only, with respect to ${m[3]}` });
    }
    // d/dx, (d/dx), (d/d x)
    for (const m of code.matchAll(new RegExp(`(^|[^A-Za-z0-9_.])(\\(\\s*)?d\\s*/\\s*d\\s*(${VAR})(?![A-Za-z0-9_])(\\s*\\))?`, "g"))) {
      const paren = !!m[2] && !!m[4];
      const from = m.index + m[1].length + (m[2] && !paren ? m[2].length : 0);
      const to = m.index + m[0].length - (m[4] && !paren ? m[4].length : 0);
      let b = to; while (b < end && code[b] === " ") b++;
      const bare = /^([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_('])/.exec(code.slice(b));
      if (bare && fns.has(bare[1])) {
        out.push({ op: [offset + from, offset + to], body: [offset + b, offset + b + bare[1].length], v: m[3], what: `derivative of ${bare[1]}(${m[3]}) only, with respect to ${m[3]}` });
        continue;
      }
      const e = bodyEnd(code, b, end);
      let last = e; while (last > b && code[last - 1] === " ") last--;
      if (last <= b) { out.push({ op: [offset + from, offset + to], body: null, v: m[3], what: `d/d${m[3]} with nothing after it` }); continue; }
      out.push({ op: [offset + from, offset + to], body: [offset + b, offset + last], v: m[3], what: `derivative with respect to ${m[3]} of: ${code.slice(b, last)}` });
    }
    offset += line.length + 1;
  }
  return out.sort((a, b) => a.op[0] - b.op[0]);
}
