#!/usr/bin/env node
// tmcpp: compile, check and preview TMC++ files. Run `tmcpp --help` for the commands.
// Imports resolve before compiling: ./relative files from disk, gh:user/repo/path@ref and
// https:// URLs from the network, std/... from the bundled libraries.
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { readInput } from "./cli-input.js";
import { compileFile } from "./load-node.js";

function version() {
  return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}

const HELP = `tmcpp ${version()}: compile TMC++ to DesModder Text Mode (TMC)

  tmcpp new [graph.tmcpp]           write a starter graph (the hello world example) to try the rest on
  tmcpp graph.tmcpp                 print the compiled TMC, or errors with line numbers
  tmcpp compile graph.tmcpp         the same, spelled out
  tmcpp < graph.tmcpp               read the source from standard input
  tmcpp check graph.tmcpp           compile, then validate with DesModder's own parser
  tmcpp check graph.tmcpp --runtime also load it in real Desmos and report what Desmos rejects
                                    (--at a=1 b=2 sets sliders first; --json for tools)
  tmcpp preview graph.tmcpp [opts]  render a PNG in real Desmos (needs playwright-core)
  tmcpp fmt graph.tmcpp [--write]   tidy indentation and blank lines (prints, or --write saves; --check for CI)
  tmcpp describe graph.tmcpp        list sliders, functions, components, classes and imports (--json)
  tmcpp mcp                         run an MCP server on stdio (compile, check, describe, preview, and the Desmos link)
  tmcpp pair                        show the code that links the browser extension to tmcpp mcp
  tmcpp --version

preview options:
  --at a=1 b=pi/2         slider values for every frame
  --sweep a=0..2pi/9      9 frames as a contact sheet (..= includes the end)
  --out frame.png         output file (default: graph.preview.png)
  --width 1600  --cols 3  image width and sheet columns
  --show                  open a visible browser window

Preview drives your installed Chrome or Edge through playwright-core, an optional extra:
  npm install -g playwright-core      (next to a global tmcpp)
  npx -p @ikeasourpatches/tmcpp -p playwright-core tmcpp preview graph.tmcpp

Paste the output into DesModder's Text Mode, or use the browser extension.
Syntax: https://github.com/IkeaSourPatches/tmcpp/tree/main/docs/syntax`;

const argv = process.argv.slice(2);
const cmd = argv[0];

async function compileCmd(path) {
  if (path === undefined && process.stdin.isTTY) {
    console.error("tmcpp: give a .tmcpp file, or pipe one in (tmcpp --help)");
    return 1;
  }
  const source = readInput(path);
  if (source === null) return 1;
  const { tmc, errors, warnings } = await compileFile(source, path ?? "");
  const name = path ?? "<stdin>";
  for (const w of warnings) console.error(`${name}:${w.line}: warning: ${w.message}`);
  for (const e of errors) console.error(`${name}:${e.line}: error: ${e.message}`);
  if (errors.length) return 1;
  console.log(tmc);
  return 0;
}

if (cmd === "--help" || cmd === "-h" || cmd === "help") { console.log(HELP); process.exit(0); }

if (cmd === "new") {
  const file = argv.slice(1).find((a) => !a.startsWith("-")) ?? "graph.tmcpp";
  if (existsSync(file)) {
    console.error(`tmcpp: ${file} already exists; pick another name (tmcpp new other.tmcpp)`);
    process.exit(1);
  }
  writeFileSync(file, readFileSync(new URL("../examples/hello.tmcpp", import.meta.url), "utf8"));
  console.log(`Wrote ${file}, a hello world that writes itself. Next:\n  tmcpp ${file}          compile it\n  tmcpp check ${file}    validate it`);
  process.exit(0);
}
if (cmd === "--version" || cmd === "-v") { console.log(version()); process.exit(0); }

if (cmd === "check") {
  const { runCheck } = await import("./check.js");
  process.exit(await runCheck(argv.slice(1)));
} else if (cmd === "preview") {
  const { runPreview } = await import("./preview.js");
  await runPreview(argv.slice(1));
} else if (cmd === "fmt") {
  const { format } = await import("./language.js");
  const files = argv.slice(1).filter((a) => !a.startsWith("--"));
  const write = argv.includes("--write"), checkOnly = argv.includes("--check");
  if (!files.length && process.stdin.isTTY) {
    console.error("tmcpp fmt: give .tmcpp files, or pipe one in");
    process.exit(1);
  }
  // Read every input before --write changes any file.
  const inputs = (files.length ? files : [undefined]).map((file) => ({ file, text: readInput(file) }));
  if (inputs.some(({ text }) => text === null)) process.exit(1);
  for (const { file, text } of inputs) {
    const out = format(text);
    if (checkOnly) {
      if (out !== text) {
        console.error(`${file ?? "<stdin>"}: not formatted`);
        process.exitCode = 1;
      }
    } else if (write && file) {
      if (out !== text) { writeFileSync(file, out); console.error(`formatted ${file}`); }
    } else process.stdout.write(out);
  }
} else if (cmd === "describe") {
  const { describe, describeText } = await import("./describe.js");
  const path = argv.slice(1).find((a) => !a.startsWith("--"));
  const source = readInput(path);
  if (source === null) process.exit(1);
  const d = await describe(source, { path: path ?? "" });
  console.log(argv.includes("--json") ? JSON.stringify(d, null, 2) : describeText(d));
  process.exit(d.errors.length ? 1 : 0);
} else if (cmd === "mcp") {
  const { runMcp } = await import("./mcp.js");
  await runMcp();
} else if (cmd === "pair") {
  const { pairing } = await import("./link.js");
  const { code, file } = pairing();
  console.log(`${code}\n\nIn Desmos: open the TMC++ panel, choose ⋯ > Link AI or VS Code, paste the code, press Link.\nThe code is kept in ${file}; delete that file to make a new one.`);
} else if (cmd === "compile") {
  process.exit(await compileCmd(argv[1]));
} else if (cmd?.startsWith("-")) {
  console.error(`tmcpp: unknown option '${cmd}' (tmcpp --help)`);
  process.exit(1);
} else {
  process.exit(await compileCmd(cmd));
}
