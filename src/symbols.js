// Source-level definitions shared by the editors and tmcpp describe.
import { splitArgs } from "./components.js";

export function stripComment(line) {
  let inStr = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\" && inStr) { i++; continue; }
    if (line[i] === '"') inStr = !inStr;
    else if (!inStr && line.startsWith("//", i)) return line.slice(0, i);
  }
  return line;
}

/** A component or macro header, after stripping comments. Defaults can contain calls, lists and actions. */
export function componentHeader(line) {
  const m = /^(\s*(component|macro)\s+)([A-Za-z_]\w*)\s*\((.*)\)\s*\{\s*$/.exec(line);
  return m && { kind: m[2], name: m[3], col: m[1].length, params: splitArgs(m[4]).filter(Boolean) };
}

/** The spelling an import exposes, or null. A bare selector includes every kind of that name. */
export function importedName(imp, name, kind) {
  if (name.startsWith("_")) return null;
  const marker = kind === "class" ? "." : kind === "color" ? "#" : "";
  if (imp.names && !imp.names.includes(name) && !imp.names.includes(marker + name)) return null;
  return imp.ns ? imp.ns + (marker ? "-" : ".") + name : name;
}
