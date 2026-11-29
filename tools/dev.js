#!/usr/bin/env node
// Rebuild everything you run from this checkout whenever a file changes: npm run dev
//   extension/dist/   the browser extension (then press reload on TMC++ in chrome://extensions)
//   vscode/dist/      the VS Code extension (then Developer: Reload Window)
//   src/std/index.js  the built-in libraries, when a file in library/std changes
// The CLI and the MCP server run straight from src/, so they're always current.
import { context } from "esbuild";
import { watch } from "node:fs";
import { spawnSync } from "node:child_process";

const stamp = () => new Date().toLocaleTimeString();
const report = (what) => ({
  name: "report",
  setup(b) {
    b.onEnd((r) => console.log(r.errors.length ? `${stamp()}  ${what}: ${r.errors.length} error(s)` : `${stamp()}  built ${what}`));
  },
});

// The built-in libraries are bundled from library/std: rebuild them first, and again when one changes.
const buildStd = () => spawnSync(process.execPath, ["tools/build-std.js"], { stdio: "inherit" });
buildStd();
let pending = null;
watch("library/std", () => { clearTimeout(pending); pending = setTimeout(buildStd, 100); });

const common = { bundle: true, loader: { ".tmcpp": "text" }, logLevel: "error" };
const contexts = await Promise.all([
  context({ ...common, entryPoints: ["extension/src/main.js"], format: "iife", target: "chrome111", outfile: "extension/dist/tmcpp.js", legalComments: "eof", minifyWhitespace: true, minifySyntax: true, plugins: [report("extension")] }),
  context({ ...common, entryPoints: ["extension/src/bridge.js"], format: "iife", target: "chrome111", outfile: "extension/dist/bridge.js" }),
  context({ ...common, entryPoints: ["extension/src/background.js"], format: "iife", target: "chrome111", outfile: "extension/dist/background.js" }),
  context({ ...common, entryPoints: ["vscode/src/extension.js"], platform: "node", format: "cjs", target: "node18", external: ["vscode"], outfile: "vscode/dist/extension.js", plugins: [report("VS Code extension")] }),
]);
await Promise.all(contexts.map((c) => c.watch()));
console.log("watching: edit any file and the extensions rebuild. Ctrl+C to stop.");
