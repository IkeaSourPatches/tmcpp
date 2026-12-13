import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
const run = (args, input = "", cwd) => spawnSync(process.execPath, [cli, ...args], { cwd, input, encoding: "utf8" });

const messy = 'folder "A" {\ny = x\n}\n';
const tidy = 'folder "A" {\n  y = x\n}\n';

test("fmt prints all files in order and checks every input before writing", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tmcpp-fmt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "a.tmcpp"), "a = 1\n");
  writeFileSync(join(dir, "b.tmcpp"), messy);
  const printed = run(["fmt", "a.tmcpp", "b.tmcpp"], "", dir);
  assert.equal(printed.status, 0, printed.stderr);
  assert.equal(printed.stdout, "a = 1\n" + tidy);
  const missing = run(["fmt", "--write", "b.tmcpp", "missing.tmcpp"], "", dir);
  assert.equal(missing.status, 1);
  assert.equal(missing.stderr.trim(), "tmcpp: missing.tmcpp doesn't exist. Make a starter graph with:  tmcpp new missing.tmcpp");
  assert.equal(readFileSync(join(dir, "b.tmcpp"), "utf8"), messy);
  const written = run(["fmt", "--write", "a.tmcpp", "b.tmcpp"], "", dir);
  assert.equal(written.status, 0, written.stderr);
  assert.equal(written.stdout, "");
  assert.equal(written.stderr.trim(), "formatted b.tmcpp");
  assert.equal(readFileSync(join(dir, "b.tmcpp"), "utf8"), tidy);
});

test("fmt --check on stdin sets the exit status without printing the source", () => {
  const bad = run(["fmt", "--check"], messy);
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, "");
  assert.equal(bad.stderr.trim(), "<stdin>: not formatted");
  const good = run(["fmt", "--check"], tidy);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.stdout, "");
  assert.equal(run(["fmt"], messy).stdout, tidy);
});

test("check and preview do not mistake option values for missing files", () => {
  const check = run(["check", "--at", "a=bad"]);
  assert.equal(check.status, 1);
  assert.match(check.stderr, /check: can't read the number 'bad'/);
  const preview = run(["preview", "--out", "frame.png", "--width", "600"]);
  assert.equal(preview.status, 1);
  assert.match(preview.stderr, /usage: tmcpp preview FILE/);
});
