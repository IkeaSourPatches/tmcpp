# Earlier milestones: v1 to v3

[README](../README.md#roadmap) · Milestones M1 to M20: v1 and v2 (up to 0.2.0), then v3 (0.3.0) with libraries, the CLI, the MCP server and the editor work. Later milestones are in the README's roadmap.

| Milestone | State |
| --- | --- |
| M1 line compiler | done |
| M2 classes, inline styles, labels, settings, playback, tables, tickers | done |
| M3 browser extension with live compile, stable ids and the metadata note | done |
| M4 decompile: rebuild TMC++ from a graph, with Desmos UI edits as inline overrides | done |
| M5 components: `component Spring(A, B) { ... }` and `new Spring(...) as s1` | done |
| M6 components inside components, `p.a.n` paths, stacked tails | done |
| M7 list instances: `new Cell(i, j) for i = [1...9], j = [1...9] as cells` | done |
| M8 round trip: "From graph" gives back `new` lines, `if` blocks, imports and component definitions | done |
| M9 inline and block [if statements](syntax/logic.md#conditionals) | done |
| M10 merged ticker actions (`tick` in components) | dropped, not doing it |
| M10 [scientific notation](syntax/basics.md#scientific-notation): `3e-3`, `1.5E8` | done |
| M11 ship v2: version 0.2.0, changelog, packaged extension and VS Code extension | done |
| M12 [libraries](syntax/libraries.md): `import`, the Library panel, GitHub imports, built-in `std/styles`, `std/ui`, `std/shapes`, `std/easing`, `std/3d`, `std/color`, `std/orbits` | done |
| M13 npm CLI: `tmcpp check`, `tmcpp preview` | done |
| M14 [MCP server](../README.md#mcp-server) with the Desmos tab link | done (the eval of how well AI models write it is shelved) |
| M15 Chrome Web Store, and publishing from CI: the v3 release, 0.3.0 | done |
| M16 editor smarts: hover docs, member completion, go to definition, rename, `tmcpp fmt`, in the panel and VS Code | done |
| M17 language additions: `let`, enums, private library names | done |
| Checks: wrong argument counts and constant parameters at compile time, `check --runtime` in real Desmos, `describe` | done |
| M18 current Text Mode, bundled: `\|x\|`, regressions, `id` | done |
| M19 `fill 0` stays clickable | done |
| M20 [syntax revamp](syntax/macros.md): lambdas, macros, compile-time `for` loops, `while` as a ticker | done |
