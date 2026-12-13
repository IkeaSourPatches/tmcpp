// M26: recover simple numeric for loops in hand-made graphs. A candidate must
// expand to exactly the same TMC as the ordinary, one-expression-per-line rebuild.
import { compile } from "./compile.js";

// Leave names, scientific notation and the tail alone. A numeric subscript
// is special: P_2 can become P_{i}. Odd entries are the numeric slots.
const parts = (math) => math.split(/((?<![\w.])\d+(?:\.\d+)?(?![\d.]|[eE][+-]?\d)|(?<=_)\d+\b)/);

function valuesText(values) {
  const nums = values.map(Number);
  const [a, b] = nums, step = b - a;
  if (step && nums.every((n, i) => Number.isSafeInteger(n) && String(n) === values[i] && n === a + i * step)) {
    return Math.abs(step) === 1 ? `[${a}...${nums.at(-1)}]` : `[${a}, ${b} ... ${nums.at(-1)}]`;
  }
  return `[${values.join(", ")}]`;
}

/** Match one varying value, possibly repeated, e.g. P_1 = (1, 0), P_2 = (2, 0), ... */
function loopAt(rows, start, name) {
  const first = rows.get(start), next = rows.get(start + 1);
  if (!first || !next || !rows.has(start + 2)) return null;
  const a = parts(first.math), b = parts(next.math);
  if (a.length !== b.length) return null;
  const slot = a.findIndex((s, i) => s !== b[i]);
  if (slot < 0 || slot % 2 === 0) return null;
  const varies = a.map((s, i) => s !== b[i]);
  const values = [];
  while (values.length < 500) {
    const row = rows.get(start + values.length);
    if (!row || row.pos !== first.pos + values.length || row.indent !== first.indent || row.tail !== first.tail) break;
    const p = parts(row.math);
    if (p.length !== a.length || !p.every((s, i) => varies[i] ? i % 2 === 1 && s === p[slot] : s === a[i])) break;
    values.push(p[slot]);
  }
  if (values.length < 3) return null;
  const body = a.map((s, i) => {
    if (!varies[i]) return s;
    if (a[i - 1].endsWith("_")) return `{${name}}`;
    // A coefficient touching a name needs a space: 2x becomes i x, not ix.
    return /^[A-Za-z]/.test(a[i + 1]) ? name + " " : name;
  }).join("");
  const { indent, tail } = first;
  return { count: values.length, lines: [
    `${indent}for ${name} in ${valuesText(values)} {`,
    `${indent}  ${body}${tail ? "  " + tail : ""}`,
    indent + "}",
  ] };
}

/** rows maps output line numbers to expressions. Notes, folders and tables are boundaries. */
export function recoverLoops(lines, rows) {
  if (rows.size < 3) return lines;
  const flat = lines.join("\n");
  const names = new Set(flat.match(/[A-Za-z]\w*/g));
  let name = "i";
  for (let n = 2; names.has(name); n++) name = "i" + n;
  const out = [];
  let changed = false;
  for (let i = 0; i < lines.length;) {
    const loop = loopAt(rows, i, name);
    if (!loop) { out.push(lines[i++]); continue; }
    out.push(...loop.lines);
    changed = true;
    i += loop.count;
  }
  if (!changed) return lines;
  // Compare the whole file, including style blocks and settings. Only the
  // automatic watermark depends on the spelling of the source.
  try {
    const a = compile(flat, { watermark: false });
    const b = compile(out.join("\n"), { watermark: false });
    if (!a.errors.length && !b.errors.length && a.tmc === b.tmc) return out;
  } catch { /* Keep the ordinary rebuild if either compilation fails. */ }
  return lines;
}
