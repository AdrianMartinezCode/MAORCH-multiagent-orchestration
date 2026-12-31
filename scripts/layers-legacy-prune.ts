// Drops the entries of test/layers-legacy.json that are no longer legacy files
// (moved or deleted), and those of test/layers-old-names.json that no longer
// apply (renamed, moved or deleted). It never adds one:
//   pnpm layers:prune
// A folder that empties is still removed by hand from LEGACY_ROOTS.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  findViolations,
  type OldNames,
  pruneLegacy,
  pruneOldNames,
} from "../test/layers/rules.ts";

const root = join(import.meta.dirname, "..");
const list = join(root, "test/layers-legacy.json");
const names = join(root, "test/layers-old-names.json");

const files: Record<string, string> = {};
for (const rel of readdirSync(join(root, "src"), { recursive: true })) {
  const file = `src/${String(rel).replaceAll("\\", "/")}`;
  if (file.endsWith(".ts")) {
    files[file] = readFileSync(join(root, file), "utf8");
  }
}
/** Unchanged content is left alone: Biome formats these files its own way. */
const write = (path: string, value: unknown) => {
  const before = JSON.stringify(JSON.parse(readFileSync(path, "utf8")));
  if (before === JSON.stringify(value)) return;
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

const listed: string[] = JSON.parse(readFileSync(list, "utf8"));
const kept = pruneLegacy(files, listed);
write(list, kept);
console.log(`removed ${listed.length - kept.length}, kept ${kept.length}`);

const oldNames: OldNames = JSON.parse(readFileSync(names, "utf8"));
const keptNames = pruneOldNames(findViolations(files), oldNames);
write(names, keptNames);
const count = (map: OldNames) => Object.values(map).flat().length;
console.log(
  `old names: removed ${count(oldNames) - count(keptNames)}, kept ${count(keptNames)}`,
);
