// End-to-end: everything we emit must parse with DesModder's real Text Mode parser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildConfig, textToRaw } from "../src/tmc-core.js";
import { compile } from "../src/compile.js";

const cfg = buildConfig({});
const parse = (tmc) => textToRaw(cfg, tmc)[0].diagnostics.map((d) => d.message);

// Libraries the examples import, by the id they resolve to.
const exampleLibs = Object.fromEntries(readdirSync("examples/lib").map((f) => [`examples/lib/${f}`, readFileSync(`examples/lib/${f}`, "utf8")]));
for (const f of readdirSync("examples").filter((f) => f.endsWith(".tmcpp"))) {
  test(`examples/${f} parses in TMC`, () => {
    const source = readFileSync(`examples/${f}`, "utf8").replace(/\r\n/g, "\n");
    const r = compile(source, { libraries: exampleLibs, from: `examples/${f}` });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(parse(r.tmc), []);
    const exported = `examples/${f.replace(/\.tmcpp$/, ".tmc")}`;
    if (existsSync(exported)) {
      assert.equal(readFileSync(exported, "utf8").replace(/\r\n/g, "\n").trimEnd(), r.tmc.trimEnd(),
        `${exported} is stale. Regenerate it with node src/cli.js examples/${f} > ${exported}`);
    }
  });
}

test("blocks and items parse in TMC", () => {
  const src = `
settings no-grid lock degrees
folder "Data" {
  table pinned {
    X = [1, 2, 3]
    Y = [4, 5, 6] . drag xy open
  }
}
ticker a -> a + 1 . play 500ms
a = 0
image "pic" @{ width: 5, height: 5, center: (0, 0) }
(1, 2) . cross point-opacity 0.5 secret
1 + 7/2 . fraction
`;
  const r = compile(src);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(parse(r.tmc), []);
});

test("tmcpp new writes the hello world; a missing file is a plain message, not a stack trace", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), "tmcpp-new-"));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8" });
  const missing = run("graph.tmcpp");
  assert.equal(missing.status, 1);
  assert.equal(missing.stderr.trim(), "tmcpp: graph.tmcpp doesn't exist. Make a starter graph with:  tmcpp new graph.tmcpp");
  assert.equal(run("check", "graph.tmcpp").status, 1);
  assert.equal(run("new").status, 0);
  assert.equal(readFileSync(join(dir, "graph.tmcpp"), "utf8"), readFileSync(new URL("../examples/hello.tmcpp", import.meta.url), "utf8"));
  assert.match(run("new").stderr, /already exists/);
  const compiled = run("graph.tmcpp");
  assert.equal(compiled.status, 0, compiled.stderr);
  assert.ok(existsSync(join(dir, "graph.tmcpp")));
});
