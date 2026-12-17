# Contributing to TMC++

Thanks for helping. Bug reports, example graphs, std library components and fixes are all welcome.

## Reporting a bug

Open an issue with the **Bug report** template. The most useful thing you can include is the **smallest TMC++ source that shows the problem**, together with what you expected and what happened. If it involves a graph, include the Desmos link.

## Setting up

Requires Node 22 or newer for the tests (they use Node's built-in WebSocket); the package itself runs on Node 20. Don't add runtime dependencies: the compiler, CLI and MCP server run on Node's standard library and the bundled `vendor/text-mode-core`.

```sh
npm install
npm test                       # compiler, parser, round-trip and std library tests
npm run test:desmos            # optional panel smoke test in headless Chrome or Edge
node src/cli.js check file.tmcpp # compile and validate with DesModder's own parser
npm run build:ext              # the browser extension (extension/dist)
npm run build:vscode           # the VS Code extension (vscode/dist)
npm run dev                    # rebuild both extensions on every change (then reload them)
node src/cli.js mcp            # the MCP server, for trying tools by hand
```

`npm run test:desmos` rebuilds the browser bundle and loads it on desmos.com in a fresh headless browser. It checks the panel’s graph round trip, live edits, screenshot and clipboard output using sample expressions. It needs internet access. Pairing and clipboard writes are simulated.

The README explains how to load the extension in Chrome. After rebuilding it, reload TMC++ in `chrome://extensions` and then the Desmos tab.

## The bundled Text Mode library

`vendor/text-mode-core/index.js` is a build of DesModder's `text-mode-core`, because npm's copy is from 2023. Its README records the DesModder commit and the esbuild command. To update it, build from a fresh DesModder clone, replace the file, update the commit, and run `npm test`: Text Mode sometimes renames style keys (`fractionDisplay`, `domain: @{ t: ... }`), and the tests catch that. Every file imports it through `src/tmc-core.js`.

## Where work belongs

Four interfaces share one compiler, so the costly bugs come from two parts reading the same thing differently: a default the compiler understood but the editor didn't, or a manual edit the graph kept but From graph lost. Change the part that owns the information, then check where the parts meet.

| Responsibility | Source of truth | How to check a change |
| --- | --- | --- |
| Language and compilation | [`src/compile.js`](src/compile.js) orders the passes; imports, expansion, actions, conditions, rewrites and naming have their own modules. [`src/tmc-core.js`](src/tmc-core.js) wraps DesModder's parser. | Compile the examples, parse their TMC and compare the output with the previous revision. Parsing alone can't show how Desmos evaluates it: use `check --runtime`. |
| Graph round trips | [`src/meta.js`](src/meta.js) records the source and identity of each row, [`src/decompile.js`](src/decompile.js) rebuilds edited rows (From graph) and [`src/live.js`](src/live.js) decides what a live edit patches. | Test untouched, edited, moved and interleaved rows. Recompile the rebuilt source and compare its rows, math and styles with the graph. |
| Editors and the graph link | [`src/language.js`](src/language.js) and [`src/symbols.js`](src/symbols.js) serve both the browser panel and VS Code; [`src/link.js`](src/link.js) connects local tools to the Desmos tab. | Try imported definitions, switching documents, rejected updates and slow responses. |
| User interfaces | The [browser panel](extension/src/main.js), [VS Code](vscode/src/extension.js), the [CLI](src/cli.js) and the [MCP server](src/mcp.js). | Keep file access, browser state, arguments and presentation in their own interface, not in the shared code. |
| Libraries and examples | [`library/std/`](library/std) holds the built-in libraries; [`examples/`](examples) holds graphs, some with a compiled `.tmc` next to them. | Edit the library source and run `npm run build:std`. The tests check the bundle and the compiled companions. |
| Docs and releases | The [syntax guide](docs/syntax/README.md) and the [docs site](site) built from it, the [build tools](tools), [CI](.github/workflows/ci.yml) and the [release guide](docs/release.md). | Run `npm run build:docs` after changing headings, and `npm run site:build` if you changed the site. For a release, check the versions in every package, the browser ZIP and the VS Code bundle. |

## Making a change

- **Keep the v1 promise.** Plain TMC and older TMC++ must compile exactly as before. If a change alters what existing source means, say so in the pull request and in `CHANGELOG.md`.
- **Add a test** in `test/` for every fix or feature, and run `npm test` before opening the pull request. Tests compile the source and run the result through DesModder's parser, so they catch output Desmos would reject.
- **Update the syntax reference** in `docs/syntax/` (one page per topic) when you add or change syntax, and the README only if it changes the essentials. Every `js` code block in them should compile and pass `tmcpp check`. Give each topic its own heading, so it can be linked, then run `npm run build:docs` to update the contents list in `docs/syntax/README.md`; a test fails if you forget, or if a `#heading` link points nowhere. Note user-facing changes under "Unreleased" in `CHANGELOG.md`.
- **Error messages** name the TMC++ line, say what's wrong in plain words, and suggest a fix where there is one, like `Unknown class '.curv' (did you mean '.curve'?)`.

Some graphs in `examples/` have a compiled `.tmc` next to the `.tmcpp` source. If you change one, regenerate its companion with `node src/cli.js examples/demo.tmcpp > examples/demo.tmc` (substitute the graph name). The example tests compare both files using LF line endings.

## The std libraries

The built-in libraries (`import "std/ui"`) live in `library/std/*.tmcpp`. After editing one, run `npm run build:std`; a test fails if the bundled copy is out of date. Every definition is compiled, used once and parsed in `test/std.test.js`. For anything that draws, also check it in real Desmos, because the parser accepts some things that look wrong on the graph.

A few rules that keep components clean in Desmos:

- **Hide locals that hold a point** (`u = B - A . hidden`). Otherwise Desmos draws them as stray dots.
- **Don't define a local in terms of `x` or `y`.** Desmos plots it as a curve. Write the expression inline instead.
- **Give drawn lines an explicit colour,** so they don't get Desmos's rotating default colours. An instance tail still overrides it.

## Releases

The release steps, the first Chrome Web Store upload and the CI publishing workflow are in [docs/release.md](docs/release.md).

## Pull requests

Keep them focused on one thing and fill in the template. Small pull requests get reviewed faster.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`.

- **type**: `feat` (new syntax or feature), `fix` (a bug), `docs`, `test`, `refactor` (no change in behaviour), `perf`, `build` (bundles, `npm run build:*`), `ci` (workflows), `chore` (everything else, like version bumps).
- **scope**, optional: the part touched: `compiler`, `panel`, `vscode`, `cli`, `mcp`, `std`, `docs`, `release`.
- **summary**: imperative, lower case, no full stop, at most about 70 characters: `fix(compiler): rename a sum index that clashes with a parameter`.
- **body**, optional, after a blank line: what was wrong and why this fixes it, wrapped at about 72 characters.
- A change that breaks existing TMC++ code gets `!` after the type (`feat(compiler)!: ...`) and a `BREAKING CHANGE:` line in the body.
- One logical change per commit. Don't commit `src/std/index.js` when the build only rewrote it.
