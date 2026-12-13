// Optional integration check. Run npm run test:desmos to build first.
// A fresh headless tab runs the real panel and calculator. We stand in for
// the pairing transport and system clipboard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withDesmos } from "../src/preview.js";

test("Desmos panel: recover a loop, patch, pull, screenshot and copy imported TMC", async () => {
  await withDesmos(async (page) => {
    page.on("dialog", (dialog) => dialog.type() === "confirm" ? dialog.accept() : dialog.dismiss());
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } } });
      // Exercise the page side of the link without a paired browser profile.
      window.requestPanel = (op, args = {}) => new Promise((resolve, reject) => {
        const seq = Math.random();
        const timer = setTimeout(() => reject(new Error(`No answer to ${op}`)), 15000);
        function reply({ data }) {
          if (data?.tmcpp !== "link-res" || data.seq !== seq) return;
          window.removeEventListener("message", reply);
          clearTimeout(timer);
          if (data.ok) resolve(data.data);
          else reject(new Error(data.error));
        }
        window.addEventListener("message", reply);
        window.postMessage({ tmcpp: "link-req", seq, op, args }, location.origin);
      });
      Calc.setBlank();
      Calc.setExpressions([1, 2, 3, 4].map((n) => ({
        id: "point" + n, latex: `P_{${n}}=\\left(${n},0\\right)`, color: "#2d70b3",
      })));
    });
    await page.evaluate(readFileSync("extension/dist/tmcpp.js", "utf8"));
    await page.click("#tmcpp-toggle");
    await page.click("#tmcpp-more");
    await page.click("#tmcpp-loops");
    const editor = () => page.evaluate(async () => (await requestPanel("pull", { from: "editor" })).source);
    assert.match(await editor(), /for i in \[1\.\.\.4\]/);
    await page.click("#tmcpp-run");
    const rows = await page.evaluate(() => Calc.getState().expressions.list.filter((e) => e.latex).map((e) => e.latex));
    assert.deepEqual(rows, [1, 2, 3, 4].map((n) => `P_{${n}}=\\left(${n},0\\right)`));
    await page.click("#tmcpp-fromgraph");
    assert.match(await editor(), /for i in \[1\.\.\.4\]/);

    const result = await page.evaluate(async () => {
      const source = "a = 2 [ : 8] . #blue\n(cos(t), sin(t)) . #red\ny = x";
      const live = await requestPanel("live", { source });
      if (!live.ok) throw new Error(JSON.stringify(live.errors));
      const state = Calc.getState();
      const [slider, curve] = state.expressions.list.filter((e) => e.latex);
      slider.latex = "a=7";
      slider.slider.max = "20";
      curve.parametricDomain = { min: "", max: "360" };
      Calc.setState(state);
      const patch = await requestPanel("live", { source: source.replace("y = x", "y = 2x") });
      const rebuilt = await requestPanel("pull", { inferLoops: true });
      const { png } = await requestPanel("screenshot", { width: 1200 });
      return { patch, rebuilt, prefix: png.slice(0, 40) };
    });
    assert.match(result.patch.message, /updated 1 line/);
    assert.deepEqual(result.rebuilt.warnings, []);
    assert.match(result.rebuilt.source, /a = 7 +\[ : 20\] \. #blue/);
    assert.match(result.rebuilt.source, /max: 360/);
    assert.match(result.prefix, /^data:image\/png;base64,iVBORw0KGgo/);

    const imported = await page.evaluate(() => requestPanel("live", {
      source: 'import "./lib.tmcpp"\ny = k*x', from: "/app/main.tmcpp", libraries: { "/app/lib.tmcpp": "k = 7" },
    }));
    assert.equal(imported.ok, true);
    await page.click("#tmcpp-more");
    await page.click("#tmcpp-tmc");
    const copied = await page.evaluate(() => window.copied);
    assert.match(copied, /k = 7;/);

    const invalid = await page.evaluate(() => requestPanel("live", { source: "new Missing() as m" }));
    assert.equal(invalid.ok, false);
    await page.click("#tmcpp-more");
    await page.click("#tmcpp-tmc");
    assert.equal(await page.evaluate(() => window.copied), copied);
    assert.match(await page.locator("#tmcpp-out").innerText(), /Unknown component/);
  });
});
