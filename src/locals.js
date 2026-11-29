// `local R = 140` inside a folder: a helper only that folder can see.
// It is renamed with the folder's name (R in "Sphere body" -> R_spherebody) and hidden like
// `let`, so two folders can each have their own R without Desmos seeing R defined twice.

const LOCAL = /^local\s+([A-Za-z][A-Za-z0-9_]*)\s*(?:\([^()]*\))?\s*=(?!=)/;
const FOLDER = /^folder\s+"((?:[^"\\]|\\.)*)"/;

/** Replace the variable `name` with `to` in a line: not inside strings (except ${...}), not after a dot. */
export function renameIn(text, name, to) {
  const word = new RegExp(`(^|[^A-Za-z0-9_.\\\\])${name}(?![A-Za-z0-9_])`, "g");
  const swap = (s) => s.replace(word, (all, pre) => pre + to);
  let out = "", i = 0;
  while (i < text.length) {
    const q = text.indexOf('"', i);
    if (q === -1) { out += swap(text.slice(i)); break; }
    out += swap(text.slice(i, q));
    let j = q + 1;
    while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
    // Inside a string only ${...} interpolation names variables.
    out += text.slice(q, j + 1).replace(/\$\{([^{}]*)\}/g, (all, inner) => "${" + swap(inner) + "}");
    i = j + 1;
  }
  return out;
}

/**
 * Turns `local` lines into `let` lines with folder-scoped names. Mutates st.text; st.src keeps
 * what was written. errors: [{ line, message }].
 */
export function scopeLocals(statements, errors) {
  if (!statements.some((st) => /^local\b/.test(st.text))) return;
  // Pair every block opener with its closer; remember which are folders.
  const stack = [], folders = [];
  statements.forEach((st, i) => {
    const t = st.text.trim();
    if (t.startsWith("}")) {
      const open = stack.pop();
      if (open && open.folder) open.folder.end = i;
    }
    if (t.endsWith("{")) {
      const f = FOLDER.exec(t);
      const kind = f ? "folder" : /^(component|macro)\b/.test(t) ? "component" : "block";
      const entry = { kind, folder: f ? { name: f[1], start: i, end: statements.length, locals: [] } : null };
      if (entry.folder) folders.push(entry.folder);
      stack.push(entry);
    }
    const m = LOCAL.exec(t);
    if (m || /^local\b/.test(t)) {
      if (!m) { errors.push({ line: st.line, message: "'local' needs a definition, like local R = 140" }); return; }
      if (stack.some((e) => e.kind === "component")) {
        errors.push({ line: st.line, message: "'local' is for folders; a component's names are already local to each instance" });
        st.text = t.replace(/^local\s+/, "let ");
        return;
      }
      const folder = [...stack].reverse().find((e) => e.kind === "folder")?.folder;
      if (!folder) {
        errors.push({ line: st.line, message: `'local ${m[1]}' must be inside a folder; outside one, use let` });
        st.text = t.replace(/^local\s+/, "let ");
        return;
      }
      if (folder.locals.some((l) => l.name === m[1])) {
        errors.push({ line: st.line, message: `'${m[1]}' is already a local of this folder` });
      } else folder.locals.push({ name: m[1], line: st.line });
      st.text = t.replace(/^local\s+/, "let ");
    }
  });
  // A suffix per folder from its name; folders with the same name get 2, 3...
  const used = new Map();
  for (const f of folders) {
    if (!f.locals.length) continue;
    const base = f.name.toLowerCase().replace(/[^a-z0-9]/g, "") || "folder";
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    f.suffix = n === 1 ? base : `${base}${n}`;
  }
  // Innermost first, in case blocks ever nest: an inner local shadows an outer one.
  for (const f of [...folders].sort((a, b) => (a.end - a.start) - (b.end - b.start))) {
    for (const l of f.locals) {
      const to = `${l.name}_${f.suffix}`;
      for (let i = f.start + 1; i < f.end; i++) statements[i].text = renameIn(statements[i].text, l.name, to);
    }
  }
}
