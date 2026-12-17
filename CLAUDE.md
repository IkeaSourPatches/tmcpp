# CLAUDE.md

Notes for AI assistants (and people) working on this repo. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the rules for changes and the commit conventions; this file adds what is easy to get wrong.

## What this is

TMC++ compiles to DesModder's Text Mode (TMC), which the bundled parser (`vendor/text-mode-core`, imported only through `src/tmc-core.js`) turns into a Desmos graph state. The browser extension (`extension/`), the VS Code extension (`vscode/`), the CLI and the MCP server (`src/cli.js`, `src/mcp.js`) all share the compiler in `src/`.

## Commands

```sh
npm test                                     # every test; run before each commit
node src/cli.js check file.tmcpp             # compile + DesModder's parser
node src/cli.js check file.tmcpp --runtime   # also load it in real Desmos (needs Chrome or Edge)
npm run build:ext                            # rebuild extension/dist after changing extension/src or src/
npm run build:docs                           # regenerate the syntax contents after adding a docs heading
npm run site:build                           # build the docs site (site/, published from main by pages.yml)
```

## Where things are

[CONTRIBUTING.md](CONTRIBUTING.md#where-work-belongs) has a table of which file owns each job and how to check a change there. Fix a problem where the information lives, not where it shows up.

`src/compile.js` runs the passes in order: parse (`let`, `local` via `src/locals.js`, reserved names) → imports → enums → loop specialisation → macros → `while` → `if` → actions → components → lambdas, then a per-line loop of math rewrites (`src/rewrite.js`: restrictions, `&&`/`||`/`!` via `src/logic.js`, `sum(... from ...)`, `d/dx`, clashing bound variables), naming (`src/implicit.js`) and styles. Final checks (argument counts, names defined twice) run on the output.

`substitute()` in `src/components.js` pastes values into names for components, macros, loops, enums and imports. It must leave names bound inside the text alone (sum indices, `for`, lambda parameters, `with`).

## Check claims against real Desmos

Desmos changes, and guesses about it have been wrong here before. Test behaviour with `check --runtime`, or a small Playwright script around `withDesmos` in `src/preview.js`, before relying on it in code or docs. Known facts, all tested:

- Desmos has native `and`/`or` in conditions, restrictions and filters, but no `not` and no `≠`. The bundled parser rejects `and`/`or`, so the compiler writes placeholders (`z_ZLGand`) that `restoreGreek()` turns back into `\operatorname{and}` after parsing; Greek letters work the same way (`z_ZGR...`).
- A sum, product, integral or comprehension variable can't share a name with a parameter of its function, or appear in its own bounds; the compiler renames it (`n_sum1`). A global of the same name is fine.
- The bundled parser's default function list predates some Desmos functions; `src/tmc-core.js` adds them (`NEWER_FUNCTIONS`, so far `tone`). A newer Desmos function that comes out as `t_one`-style names belongs there.
- `e` can't be a parameter (Euler's number). Names in `RESERVED_NAMES` (`src/implicit.js`) can't be variables.
- `f = x^2` is a variable, not a function, so `f(x)` multiplies; the compiler warns.
- Text Mode's `(d/d x)` takes everything after it; the shorthands `df/dx` and `d/dx f` are bracketed to cover `f` alone.

## Rules

- Plain TMC and older TMC++ must compile exactly as before. After touching a shared pass, compare the output of every file in `examples/` and the std libraries with the last commit.
- Every fix or feature gets a test in `test/`; every syntax change gets a docs update in `docs/syntax/` and a line under "Unreleased" in `CHANGELOG.md`.
- Commits follow Conventional Commits (see CONTRIBUTING.md). Don't commit `src/std/index.js` when a build only rewrote it.
- `docs/release-workflow.yml` is the source copy of `.github/workflows/release.yml`; change both together.
- No new runtime dependencies.
