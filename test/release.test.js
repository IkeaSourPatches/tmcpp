import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("release workflow matches its source and the three package versions agree", () => {
  const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
  assert.equal(read(".github/workflows/release.yml"), read("docs/release-workflow.yml"));
  const { version } = JSON.parse(read("package.json"));
  for (const path of ["extension/manifest.json", "vscode/package.json"]) {
    assert.equal(JSON.parse(read(path)).version, version, path);
  }
});

test("pack handles spaces and Unicode and excludes stale files from the browser ZIP", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "TMC++ 图 "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const sub of ["tools", "extension/dist", "extension/icons"]) mkdirSync(join(dir, sub), { recursive: true });
  copyFileSync("package.json", join(dir, "package.json"));
  copyFileSync("tools/pack.js", join(dir, "tools/pack.js"));
  // Only the packer is under test. Supply stand-ins for a finished build.
  writeFileSync(join(dir, "tools/build-ext.js"), "");
  const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
  writeFileSync(join(dir, "extension/manifest.json"), JSON.stringify(manifest));
  const files = ["dist/tmcpp.js", "dist/bridge.js", "dist/background.js", ...Object.values(manifest.icons)];
  for (const file of [...files, "dist/stale.js"]) writeFileSync(join(dir, "extension", file), "fixture");
  execFileSync(process.execPath, ["tools/pack.js"], { cwd: dir });
  const zip = readFileSync(join(dir, "release", `tmcpp-extension-${manifest.version}.zip`));
  // The ZIP end record holds the number of entries at byte 10 of its 22 bytes.
  assert.equal(zip.readUInt16LE(zip.length - 12), files.length + 1);
  for (const name of ["manifest.json", ...files]) assert.ok(zip.includes(name), name);
  assert.ok(!zip.includes("stale.js"));
});
