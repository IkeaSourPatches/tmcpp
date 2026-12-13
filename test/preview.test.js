import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseNumber, parseSweep, renderPreview } from "../src/preview.js";

test("preview and check accept finite slider values, including pi ratios and exponents", () => {
  for (const [value, expected] of [
    [0, 0], ["-1.5", -1.5], ["1e-3", 0.001], ["+.5E2", 50], ["3/4", 0.75],
    ["-pi", -Math.PI], ["2pi", 2 * Math.PI], [" 3 * pi / 4 ", 3 * Math.PI / 4],
  ]) assert.equal(parseNumber(value), expected);
  for (const value of [NaN, Infinity, null, true, "", "  ", ".", "-.", "*pi", "2*", "pi/0", "0/0", "1e400", "1/1e400"]) {
    assert.throws(() => parseNumber(value), /can't read the number/, String(value));
  }
});

test("preview checks the sweep range and frame count before allocating frames", () => {
  assert.deepEqual(parseSweep("a=-pi/2..=2pi/9"), { name: "a", lo: -Math.PI / 2, hi: 2 * Math.PI, n: 9, inclusive: true });
  for (const value of ["a=0..1/0", "a=0..1/1.5", "a=0..1/4294967296", "a=0..1/9007199254740992", "a=-1e308..1e308/2"]) {
    assert.throws(() => parseSweep(value), /--sweep/, value);
  }
});

test("preview rejects invalid settings before compiling or opening a browser", async () => {
  // A compile error keeps the test offline even if validation breaks.
  const source = "new Missing() as m";
  for (const v of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(renderPreview(source, { width: v }), /--width/);
    await assert.rejects(renderPreview(source, { cols: v }), /--cols/);
  }
  await assert.rejects(renderPreview(source, { at: { a: Infinity } }), /--at/);
  await assert.rejects(renderPreview(source, { sweep: { name: "a", lo: 0, hi: 1, n: 0 } }), /--sweep/);
});

test("preview and check reject missing option values and malformed slider assignments", () => {
  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  for (const [command, args, message] of [
    ["preview", ["--out", "--show"], /--out needs a value/],
    ["check", ["--at", "--json"], /--at needs a value/],
    ["check", ["--at", "a=pi/0"], /can't read the number/],
    ["preview", ["--at"], /--at needs a value/],
    ["preview", ["--at", "=2"], /--at expects name=value/],
    ["preview", ["--at", "a=1=2"], /can't read the number/],
  ]) {
    const r = spawnSync(process.execPath, [cli, command, ...args], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, message);
  }
});
