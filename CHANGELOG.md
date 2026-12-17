# Changelog

## Unreleased

### Added

- [Edit together in the Desmos panel](docs/multiuser.md) with **Share**. Exchange an offer and answer for each member. Everyone edits the same source and runs a local live graph.
- `new X(...) as k collapsed` starts the instance folder closed. From graph keeps `collapsed` on the `new` line.

### Fixed

- From graph keeps a colour you change by hand in Desmos, even to another palette colour (blue to orange). Graphs now record the colour each row was given when it loaded; graphs compiled before this keep the old rule, which treats any palette colour as automatic.
- From graph no longer moves a restriction into a `for` clause (`… for x = [1...3], y = [1...2]{c}` stays as written), and never leaves a style tail that is just `.`.
- From graph writes `sum`, `product` and `integral` with the TMC++ `from … to …` syntax, including nested operations.
- From graph omits a fixed colour in hand-made graphs only when recompiling the file gives the row the same colour.
- From graph recovers plain names such as `list` and `score` in hand-made graphs when they are unambiguous and compile identically.
- From graph keeps a component's `new` line after clicks or drags change its local values. Recompiling resets those values to their initial settings.
- From graph no longer writes style values that draw exactly like Desmos's defaults (width 2.5, line and point opacity 1, point size 8, fill 0.4) when Desmos stores them. Values that look different, such as the line opacity 0.9 the style menu can store, are still kept.

## 0.3.2 (2026-12-14)

### Added

- **From graph with loops** in the panel’s ⋯ menu and `inferLoops: true` in MCP `pull` can recover numeric `for` loops from consecutive expressions in hand-made graphs. The ordinary rebuild stays available.
- **TMC++: Preview Linked Desmos Graph** opens a snapshot of the paired tab beside the VS Code editor. It refreshes after successful live edits while visible and on demand. The link now distinguishes files with identical text in different directories and ignores late updates from a previous document.
- **`local` in folders:** `local R = 140` is a hidden helper only its folder sees, renamed after the folder (`R_spherebody`), so folders can reuse helper names.
- **`&&`, `||` and `!`** (or `and`, `or`, `not`) in conditions, restrictions and list filters. They reach Desmos as its own `and` and `or`; `!` is pushed inward and flips comparisons (`!(a > 0)` is `a <= 0`).
- **Readable sums, products and integrals:** `sum(n^2 from n = 1 to 5)`, `product(...)`, `integral(t^2 from t = 0 to x)`, with `int` as a short form and `dx` naming the variable (`int(x^2 dx from 0 to 3)`). The parentheses show what is summed; Text Mode's `sum n=(1...5)` still works.
- **Derivative shorthands:** `d/dx` without the space, `d/dtheta`, `df/dx` and `d/dx f` for a function in the file, and a bare `f'` (`f'(x)`, or `f'(t)` inside `g(t) = f'`).
- **The panel shows what each derivative covers:** the operator in purple, its operand underlined, and the scope as a tooltip.
- **`std/io`, text as geometry:** `print(text, P, size, look)` draws text in a built-in stroke font covering printable ASCII, with new lines, tabs and carriage returns. `new FullKeyboard(target, P, size)` is an on-screen US keyboard that types into a list variable,  with Shift, Caps Lock, TAB and a movable cursor (arrows, HOME, END; typing inserts at it) that types every printable character and takes `keyLook`, `heldLook` and `labelLook` options, drawn with `caret(text, keys.cursor, P, size, look)`. `clickCaret(text, keys.cursor, P, size)` moves the cursor to wherever you click in the text. `new TextBox(text, P, size, w, h, cursor = keys.cursor)` puts it all in a box that wraps long lines, scrolls to keep the cursor in view and has ▲▼ line buttons; the frame, caret, clicking and buttons can each be styled or switched off. It only draws the lines in view and lays out the text only up to a little past them, so a 445-character text updates in under a second instead of about seven. `new Controller(P, size)` is a gamepad-shaped controller with a d-pad and labelled buttons that count presses (`pad.dx`, `pad.dy`, `pad.last`, `pad.presses`), or run actions you pass (`up = py -> py + 1`). `bell(text)` beeps through Desmos's `tone()` when a new `\a` arrives; `tone()` itself now compiles (it was renamed to `t_one`). **`codes("...")`** turns a string into the list of character codes Desmos can hold, with C's escapes: `\n`, `\t` (a 4-wide tab), `\r` (back to the line start), `\v` (down a line, same column), `\f` (clears the text before it), `\a`, `\b`, `\0`, `\"`, `\'`, `\?`, `\\` and `\xHH`. See `examples/typewriter.tmcpp`.
- **`tmcpp new [file]`** writes the hello world example as a starter graph, so the README's commands work when copied in order. A missing file is now a one-line message pointing to it, not a Node stack trace.
- **New checks:** a name defined twice is an error (Desmos rejects every definition of it, which could blank a graph), and a plain variable that depends on x is a warning (`f = x^2` makes `f(x)` mean f times x).

### Fixed

- **From graph on hand-made graphs:** a restriction after an operand (`x -> 1{key = p}`, `Reset{key = r}`) comes back as a piecewise TMC can read (`{key = p: x -> 1}`); Text Mode's line breaks after `~`, `*` or before `with` are joined; regressions no longer get a colour; and `\sum`, `\prod`, regressions, `list.length` and `dt` convert directly. A named action with parameters (`tick(d) = t -> t + d, n -> n + 1`) now compiles.
- **Copy compiled TMC** in the panel now uses the same libraries and file path as Compile. A failed build leaves the clipboard intact.
- A live patch to one expression keeps manual edits to math and loop rows elsewhere in the graph when you use **From graph**.
- The browser extension packer handles spaces and non-ASCII checkout paths. The ZIP contains only the manifest, scripts and icons declared for this build.
- The bundled `examples/prism-post.tmc` now matches the seven routes in the TMC++ source.
- `check` and `preview` reject malformed slider values and non-finite ratios before opening a browser. Previews also check frame counts, ranges and image dimensions.
- **From graph** preserves edits to one-sided slider bounds, curve domains and explicit palette colours, even after a live update to another row. Moving or inserting rows inside a loop or macro keeps the new order and gives a warning.
- `tmcpp describe` and both editors now recognise components with nested defaults, including `Controller` and `NestedList`. Selective imports expose only the requested names, and named arguments point to the right parameters.
- `tmcpp fmt` prints every input, including files already formatted. `--check` also works on piped input. The CLI reports missing files by their actual path and checks all inputs before `fmt --write` changes any.
- Updating the same member on different instances in one action no longer triggers a duplicate update warning. This clears 14 warnings from `examples/prism-post.tmcpp`.
- `codes("...")` now works inside a `click(...)` action; it was left as a string, which Desmos refused.

- A component parameter's default is now read inside the component, so it can name the component's own locals and earlier parameters (`h = w`, `cursor = own`); before, it was read where the component was used.

- A sum, product, integral or comprehension variable named like a parameter of its function (`f(n) = sum(n^2 from n = 1 to n)`), or used in its own bounds, is renamed in its scope; Desmos refused it ("You can't use 'n' as an index because it's already defined").
- A component or macro parameter no longer pastes over a sum index, comprehension variable, lambda parameter or `with` name of the same name, and is now filled in after `...` (`[1...n]`).
- `a_{1}` kept its braces and lost its underscore (`a{1}`); it compiles to `a_1`.
- In the panel, the cursor's row hid the selection, so a one-row selection didn't show and drags looked a row off.

### Docs

- Commit conventions in CONTRIBUTING.md, and a CLAUDE.md with notes for AI assistants. The roadmap lists the next milestones (Desmos Geometry, multiuser in the panel, a From graph that rebuilds loops); M1 to M11 moved to `docs/milestones-v1-v2.md`.

## 0.3.1 (2026-11-29)

Everything since v3 shipped: loops in components, macros in libraries, two new built-in libraries, and a round of compiler fixes.

### Added

- **Two new built-in libraries,** both by HonestlyFranklySpeaking: `std/mvc` (gradients, Jacobian–vector products, divergence and curl, for functions of x and y) and `std/nested_lists` (`NestedList`, a component of numbered inner lists built from a function).
- **Libraries can define macros.** A library's `macro` comes in like a component (`Glow(...)`, `g.Glow(...)`, `import { Glow }`), with the library's own names inside it, and is left out when unused. From graph gives each use back as written.
- **A component's for loop can count over a parameter.** `component Row(n) { for i in [1...n] { ... } }` with `new Row(4) as r`: each different number gets its own copy of the component (`src/specialize.js`), nested components included. A slider, variable, `abstract` parameter or list instance there is one clear error.
- **Ranges take arithmetic on numbers:** `for i in [1...2*3]`.
- **`npm run dev`** rebuilds the browser and VS Code extensions (and the built-in libraries) whenever a file changes, for working from a checkout.

### Docs

- Every topic in the syntax reference has its own heading, and `docs/syntax/README.md` lists them all with links (`npm run build:docs` writes the list; a test keeps it and every `#heading` link correct). `let` has its own section, and the built-in libraries list `std/mvc`.

### Fixed

- **`while` loops:** a body of plain assignments (`x = x / 2`, the loops page's own example) now sets them; before, they only became actions when a `++` or `+=` was next to them. `while(n > 1) {` with no space is read as a loop, and an `if` / `else if` / `else` block inside a `while` picks which actions run. An empty `while` loop is a warning instead of a ticker Text Mode rejects.
- On a Windows checkout (CRLF line endings), the MCP server served each syntax page with its line of page-to-page links still in; the pages are read with LF endings now.
- **A number pasted after a number was glued on.** `2i` in a `for` loop with `i = 1` became `21`, and the same in macros (`3k` with 4 gave `34`), components and lambdas. The pasted number is now bracketed, so `2i` is `2 * (1)`.
- A variable or parameter named after a word Text Mode reads itself (`for = 3`, `f(with) = ...`, `sum`, `index`) is a clear error instead of Text Mode parse errors.
- A loop variable in a style tail is filled in: `for c in [red, #2d70b3] { y = 1 . #c }` colours each line, and `.c` picks a class, as the loops page always said.
- A `for` range with a variable or a function call (`[0...n]`, `[0...id(n)]`) is a clear error instead of nonsense names or a confusing Text Mode error.

## 0.3.0 (2026-11-26): v3

v3 makes TMC++ something you work in, not just compile with: an AI can write into your Desmos tab, the graph follows your typing live, editors understand the language, and the syntax gains lambdas, macros, loops, enums and `let`. The browser extension goes on the Chrome Web Store.

### Changed

- **The panel is roomier:** wider (up to 540 px), header buttons no longer squeeze, and the link badge sits beside the title and says who is linked: **AI**, **VS Code**, or both.
- A line ending in `n++` or `n--` no longer runs into the next line.
- A style tail passed to a component (`new Plot(#red)`) goes in as written instead of in brackets.
- **Docs reorganised.** The syntax reference is now a folder, `docs/syntax/`, with one short page per topic and an index with the cheat sheet; `docs/syntax.md` points there. The README keeps only the essentials. The MCP server serves the whole reference as `tmcpp://docs/syntax` and each page on its own. A test now compiles every example in the README and the reference.
- A component defined inside another component is one clear error at the inner definition, in a file or a library, instead of a confusing "Unmatched '}'" (or no error at all when the library's component went unused).
- Everything inside `click(...)` is an action, so `on = 1` there sets `on` even when nothing else on the line is an action shortcut.
- The old spelling `domain: @{ min, max }` is upgraded to `domain: @{ t: @{ min, max } }` (`theta` for `r = ...`), so graphs written for 0.2 keep their curve ranges.
- `. fraction` compiles to `fractionDisplay`, and a parametric's or polar curve's range to `domain: @{ t: @{ ... } }` (`theta` for polar), as the current Text Mode spells them.

### Added

- **Chrome Web Store.** The browser extension is published there, with icons and a privacy policy (`PRIVACY.md`), so it updates itself.
- **A logo.** The m in Tmc is two periods of a cosine on a Desmos grid, ending in a draggable point. The kit, with its guidelines and the script that builds it, is in `design/logo`; the extension, VS Code and the store use it.
- **M20 syntax revamp.** Lambdas (`map(L, (x) => x^2)`, `filter(L, (v) => v > 0)`, and lambdas passed to components); `macro Name(...) { ... }`, templates written where they're used, taking math or style tails; `for i in [1...5] { ... }`, written once per value with `_{i}` in names; and `while condition { ... }`, which joins the ticker. From graph gives each back as written. See `docs/syntax/macros.md`.
- **Link VS Code to Desmos.** The VS Code command **TMC++: Link to Desmos** shows the file live in your Desmos tab, using the panel's live editing, through the same pairing code as `tmcpp mcp` (on the next port, so both can link at once). With Live Share, everyone's tab follows the shared file.
- **Live editing (M21).** A **Live** button in the panel: the graph updates as you type, once the file has no errors. Changed lines are patched in place, so dragged sliders, the view and the undo history survive; adding or removing lines reloads the graph but keeps slider values and the view. The diff logic is `src/live.js`.
- **Editor smarts (M16)**, in the panel and in VS Code: hover docs for names, classes, colours, style words, components, instances, enum members and imports; member completion after `s1.`, `sp.` and `P.`; go to definition (F12, or Ctrl/Cmd+click); rename (F2), scoped so a component's parameter changes in its body, in named arguments and in `s1.coils`; and formatting (Shift+Alt+F, ⋯ > Format, VS Code's Format Document).
- **`tmcpp fmt`**: tidies indentation and blank lines and changes nothing else; `--write` saves, `--check` fails when a file isn't formatted.
- **Enums.** `mode = enum(idle, flying, landed)`: members are numbers from 1, usable in conditions, actions and math; `mode++` and `mode--` cycle through them.
- **Private library names.** `_name` definitions, components, classes and colours stay inside their library; the built-in libraries now keep their internal helpers private (`std/3d` ray solving, `std/color` gradient steps, `std/orbits` Kepler steps).
- **`let`.** `let P = ...` defines a hidden helper that other lines use; From graph gives `let` back.
- **Call checks.** Calling a function with the wrong number of arguments, or naming a parameter `e`, `pi` or `tau`, is now a compile error instead of a silent error in Desmos.
- **`tmcpp check --runtime`.** Loads the graph in real Desmos and reports Desmos's own errors by TMC++ line, with the slider values used (`--at` sets them), plus unstyled helper point lists that get drawn by accident. `--json` for tools. The MCP `check` tool takes `runtime: true`.
- **`tmcpp describe`** and an MCP `describe` tool: sliders with ranges, functions and components with parameters, classes, colours and what each import brings in.
- **Version check.** `push` and `link_status` warn when the browser extension is older than `tmcpp`.
- **3D and orbital building blocks.** `std/3d` adds camera transforms and ray intersections. New `std/color` and `std/orbits` libraries provide palettes, lighting and Kepler motion. The solar-system example uses all three.
- **Current Text Mode.** TMC++ now bundles a build of DesModder's Text Mode library from its November 2026 source instead of the npm release from 2023, so `|x|`, regression parameters and `@{ id }` work, and `tmcpp check` agrees with the extension. No runtime dependencies are left.
- **Strings can span lines.** A note or label whose closing `"` is on a later line keeps its line breaks.
- **Example:** `examples/solar-system.tmcpp`, a 3D solar system ChatGPT wrote through the MCP server.
- **Absolute value multiplies like a bracket:** `2|x - 1|`, `a|x|` and `|x||y|` get their `*`.
- **`fill 0` makes an invisible button.** It compiles to a fill too faint to see, because Text Mode turns a fill of 0 into no fill, which can't be clicked. From graph shows `fill 0` again.
- **`tmcpp check` and `tmcpp preview`.** The npm command now compiles, checks and previews: `tmcpp check graph.tmcpp` validates the output with DesModder's own parser, and `tmcpp preview graph.tmcpp --out graph.png` renders it in real Desmos (`--at`, `--sweep`, `--width`, `--cols`, `--show`). `tmcpp compile graph.tmcpp` spells out the default command.
- **MCP server.** `tmcpp mcp` serves `compile`, `check` and `preview` tools over stdio, plus the syntax reference and the built-in libraries as resources, so AI apps can write and look at TMC++ graphs. No extra dependencies.
- **Desmos link.** Pair the browser extension with `tmcpp mcp` once (`tmcpp pair`, then ⋯ > Link AI or VS Code in the panel), and the AI can `push` graphs into your open Desmos tab, `pull` them back as TMC++ with your Desmos edits, and take a `screenshot`. Localhost only, extensions only, pairing code required.
- **Preview is an optional extra.** It uses `playwright-core`, declared as an optional peer dependency, so a plain install stays small. Without it, `tmcpp preview` says how to add it.

## 0.2.0 (2026-11-23): v2

v2 adds structure on top of v1's styles: components, conditionals, actions and libraries, plus a real editor.

### Added

- **Components.** `component Name(params) { ... }` and `new Name(args) as name`. Each instance gets its own folder and collision-free variable names. Includes members (`s1.d`), default and `abstract` parameters, nesting, stacked style tails, and list instances (`new Cell(i, j) for i = [1...9], j = [1...9] as cells`) that compile to one folder of Desmos lists.
- **`if` statements.** Inline `if c then a else b`, with `else if` chains, and block `if c { ... } else { ... }`, both compiled to piecewise.
- **Actions.** `n++`, `n--`, `n += e` (`-=`, `*=`, `/=`, `^=`), `mode++ % 3`, `on = 1` inside an action, `toggle(on)`, list element updates (`L[i] = v`, merged when one action changes several), `L.push(x)`, `L.pop()` and `reset()`. Warns when one action updates the same variable twice.
- **Libraries.** `import "x"`, `import "x" as ns` and `import { A, b } from "x"`, with collision-free names and pruning of anything unused. Imports come from local files, `gh:user/repo/path@ref`, raw GitHub and gist URLs, and github.com page links.
- **Built-in libraries:** `std/styles`, `std/ui`, `std/shapes`, `std/easing` and `std/3d`.
- **Scientific notation.** `3e-3` and `1.5E8`. Euler's `e` keeps its meaning whenever it isn't glued to a number with an exponent.
- **Round trip.** "From graph" gives back `new` lines, `if` blocks, imports and component definitions as written, while they're untouched in Desmos. Lines edited in Desmos get your variable names back.
- **Editor.** The panel uses CodeMirror 6, with TMC++ highlighting, compile errors underlined as you type, autocomplete, Ctrl+/ and search.
- **Library panel.** Save the current file as a library, fetch GitHub libraries (kept offline), and insert imports.
- **VS Code extension** (`vscode/`): syntax highlighting, live compile errors, and the commands "Show compiled TMC" and "Copy compiled TMC".
- **Packaging.** `npm run pack` builds `release/tmcpp-extension-<version>.zip`.
- **On npm** as `@ikeasourpatches/tmcpp`: `npx @ikeasourpatches/tmcpp graph.tmcpp`, or install it to get the `tmcpp` command.

### Changed

- **A number glued to `e` or `E` followed by an exponent is now scientific notation.** `2e-1` used to mean `2·e − 1`. To keep the old meaning, write `2 e - 1`.
- **`++`, `--` and `+=`-style operators are action syntax.** They weren't valid Desmos math before, so existing graphs are unaffected.
- **The panel header is simpler:** From graph, Library, a ⋯ menu (Open, Save, Copy TMC, Example) and Compile.
- **The metadata note is version 2.** Notes written by 0.1 still load.

## 0.1.0 (2026-11-20): v1

- **The compiler:** CSS-style classes, named colours, one-word style tokens, labels, slider shorthand and playback, settings, tables, tickers and folders.
- **The browser extension** for desmos.com: live compile, stable ids, a metadata note, a watermark seed, and "From graph" with inline overrides for edits made in Desmos.
- **Tools:** `tools/check.js` validates output with DesModder's own parser, and `npm run preview` renders a graph to a PNG.
