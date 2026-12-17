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

test("Desmos panel: two editors share source and keep their own sliders and views", async () => {
  await withDesmos(async (host) => {
    // A separate browser context keeps the member's storage and calculator independent.
    const member = await host.context().browser().newPage({ viewport: host.viewportSize() });
    await member.goto(host.url(), { waitUntil: "domcontentloaded", timeout: 60000 });
    await member.waitForFunction(() => window.Calc?.asyncScreenshot, null, { timeout: 60000 });
    const pages = [host, member], bundle = readFileSync("extension/dist/tmcpp.js", "utf8");
    const editor = "#tmcpp-src .cm-content";
    const text = async (page) => (await page.locator(editor + " .cm-line").allTextContents()).join("\n");
    const slider = "a = 2 [0 : 8] . #blue";
    const prompts = [];
    for (const page of pages) {
      page.on("dialog", (dialog) => {
        if (dialog.type() !== "confirm") return dialog.dismiss();
        if (page === member && prompts.push(dialog.message()) === 1) return dialog.dismiss();
        return dialog.accept();
      });
      await page.evaluate(() => Calc.setBlank());
      await page.evaluate(bundle);
      await page.click("#tmcpp-toggle");
      await page.locator(editor).press("ControlOrMeta+a");
      await page.keyboard.insertText(page === host ? slider : "b = 9");
      await page.click("#tmcpp-share");
    }
    assert.equal(await text(member), "b = 9");
    const transfer = async (from, to) => {
      // A slow STUN lookup on one interface can outlast Playwright's default wait.
      await from.waitForFunction(() => document.querySelector("#tmcpp-code-out").value ||
        document.querySelector("#tmcpp-share-error").textContent, null, { timeout: 90000 });
      assert.equal(await from.textContent("#tmcpp-share-error"), "");
      await to.fill("#tmcpp-code-in", await from.inputValue("#tmcpp-code-out"));
    };
    const status = (page, label) => page.waitForFunction(
      (prefix) => document.querySelector("#tmcpp-session-status").textContent.trim().startsWith(prefix), label);
    await host.click("#tmcpp-host");
    await transfer(host, member);
    await member.click("#tmcpp-join");
    assert.equal(prompts.length, 1);
    assert.equal(await text(member), "b = 9", "declining must leave the editor untouched");
    assert.equal(await member.inputValue("#tmcpp-code-out"), "");
    await member.click("#tmcpp-join");
    await transfer(member, host);
    assert.equal(prompts.length, 2);
    await host.click("#tmcpp-accept");
    await Promise.all([status(host, "Hosting"), status(member, "Connected")]);

    const append = async (page, line) => {
      await page.locator(editor).press("ControlOrMeta+End");
      await page.keyboard.press("Enter");
      await page.keyboard.type(line);
    };
    const graph = async (page, last) => {
      await page.waitForFunction((latex) => Calc.getState().expressions.list.some((row) => row.latex === latex), last);
      return page.evaluate(() => Calc.getState().expressions.list.filter((row) => row.latex));
    };
    const synced = async (source, last) => {
      const [left, right] = await Promise.all(pages.map((page) => graph(page, last)));
      for (const page of pages) assert.equal(await text(page), source);
      assert.deepEqual(right, left);
      return left;
    };
    await synced(slider, "a=2");
    const red = "y = x + a . #red dashed width 5", blue = "y = x - a . #blue dotted width 3";
    await append(host, red);
    await synced([slider, red].join("\n"), "y=x+a");
    await append(member, blue);
    const source = [slider, red, blue].join("\n");
    const rows = await synced(source, "y=x-a");
    assert.deepEqual(rows.map((r) => r.latex), ["a=2", "y=x+a", "y=x-a"]);
    assert.deepEqual(rows.slice(1).map((r) => [r.color, r.lineStyle, r.lineWidth]), [
      ["#c74440", "DASHED", "5"], ["#2d70b3", "DOTTED", "3"],
    ]);

    // Changing one style should take the existing live patch path on both sides.
    await host.locator(editor).press("ControlOrMeta+End");
    await host.keyboard.press("Backspace");
    await host.keyboard.type("6");
    const patched = source.slice(0, -1) + "6";
    for (const page of pages) {
      await page.waitForFunction(() => document.querySelector("#tmcpp-out").textContent.includes("updated 1 line"));
      assert.equal(await text(page), patched);
      assert.equal((await graph(page, "y=x-a"))[2].lineWidth, "6");
    }

    // Adding a row forces a full live reload. Only the source should travel.
    await member.evaluate((id) => {
      Calc.setExpression({ id, latex: "a=7" });
      Calc.setMathBounds({ left: 20, right: 26, bottom: -3, top: 3 });
    }, rows[0].id);
    const center = (page) => page.evaluate(() => {
      const { xmin, xmax } = Calc.getState().graph.viewport;
      return (xmin + xmax) / 2;
    });
    await append(host, "y = 4 . #red");
    const [left, right] = await Promise.all(pages.map((page) => graph(page, "y=4")));
    assert.equal(left[0].latex, "a=2");
    assert.deepEqual(right, [{ ...left[0], latex: "a=7" }, ...left.slice(1)]);
    assert.ok(Math.abs(await center(host)) < 1e-6);
    assert.ok(Math.abs(await center(member) - 23) < 1e-6);
    const final = patched + "\ny = 4 . #red";
    for (const page of pages) assert.equal(await text(page), final);
    await host.click("#tmcpp-leave");
    await status(member, "Session ended");
    for (const page of pages) assert.equal(await page.getAttribute("#tmcpp-live", "aria-pressed"), "false");
    assert.equal(await text(member), final);
  });
});
