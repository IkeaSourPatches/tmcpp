import { test } from "node:test";
import assert from "node:assert/strict";
import { describe, describeText } from "../src/describe.js";

test("describe keeps defaults intact and skips functions local to components", async () => {
  const d = await describe('component Dot(P = (1, 2), msg = "a,b//c") { // a comment\n  f(u) = u\n  P\n}');
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.functions, []);
  assert.deepEqual(d.components, [{ name: "Dot", params: ["P = (1, 2)", 'msg = "a,b//c"'], line: 1 }]);
});

test("describe lists only the selected definitions and qualifies namespaced ones", async () => {
  const d = await describe('import { Controller } from "std/io"\nimport "std/nested_lists" as lists\nimport { .primary, #sky } from "std/styles"\nimport { lerp } from "std/easing"');
  assert.deepEqual(d.errors, []);
  const [io, lists, styles, easing] = d.imports;
  assert.deepEqual(io.components.map((c) => c.name), ["Controller"]);
  assert.deepEqual(io.functions, []);
  assert.equal(io.components[0].params[2], "buttons = [65, 66]");
  assert.equal(io.components[0].params[3], "up = (dy -> dy + 1, last -> -1, presses -> presses + 1)");
  assert.deepEqual(lists.components[0].params, ["outerSize", "initializerFunction=(x)=>[]"]);
  assert.match(describeText(d), /lists\.NestedList\(outerSize, initializerFunction=\(x\)=>\[\]\)/);
  assert.deepEqual(styles.classes.map((c) => c.name), ["primary"]);
  assert.deepEqual(styles.colors.map((c) => c.name), ["sky"]);
  assert.deepEqual(easing.functions.map((f) => f.name), ["lerp"]);
});
