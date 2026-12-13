// Read the input chosen by the command's own argument parser. Option values such as
// --out frame.png and --at a=1 aren't input paths, even when no file was given.
import { readFileSync } from "node:fs";
import { decodeSource } from "./decode.js";

/** Read a source file or stdin. On failure, report the problem and return null. */
export function readInput(path) {
  try {
    return decodeSource(readFileSync(path ?? 0));
  } catch (error) {
    if (error.code === "ENOENT" && path) {
      console.error(`tmcpp: ${path} doesn't exist. Make a starter graph with:  tmcpp new ${path}`);
    } else {
      console.error(`tmcpp: ${path ?? "<stdin>"}: ${error.message}`);
    }
    return null;
  }
}
