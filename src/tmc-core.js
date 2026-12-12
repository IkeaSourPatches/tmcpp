// DesModder's Text Mode library, the copy bundled in vendor/ (see vendor/text-mode-core/README.md).
export * from "../vendor/text-mode-core/index.js";
import { buildConfig as buildVendorConfig } from "../vendor/text-mode-core/index.js";

// Desmos functions newer than the bundled library's default list. In the browser the list comes from
// Desmos itself (buildConfigFromGlobals), but the CLI, MCP server and the compiler's own renaming use
// the default one, which would turn tone(880) into t_one(880).
const NEWER_FUNCTIONS = ["tone"];

/** buildConfig, with the newer Desmos functions known. */
export function buildConfig(config = {}) {
  const c = buildVendorConfig(config);
  for (const name of NEWER_FUNCTIONS) c.operatorNames.add(name);
  return c;
}
