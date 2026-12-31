// Drops the entries of test/layers-legacy.json that are no longer legacy files
// (moved or deleted). It never adds one:
//   pnpm layers:prune
// A folder that empties is still removed by hand from LEGACY_ROOTS.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pruneLegacy } from "../test/layers/rules.ts";

const root = join(import.meta.dirname, "..");
const list = join(root, "test/layers-legacy.json");

// Only the paths matter to pruneLegacy, so the sources are left empty.
const files: Record<string, string> = {};
for (const rel of readdirSync(join(root, "src"), { recursive: true })) {
  const file = `src/${String(rel).replaceAll("\\", "/")}`;
  if (file.endsWith(".ts")) files[file] = "";
}
const listed: string[] = JSON.parse(readFileSync(list, "utf8"));
const kept = pruneLegacy(files, listed);
writeFileSync(list, `${JSON.stringify(kept, null, 2)}\n`);
console.log(`removed ${listed.length - kept.length}, kept ${kept.length}`);
