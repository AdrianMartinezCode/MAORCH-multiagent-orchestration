// Drops the entries of test/layers-old-names.json that no longer apply
// (renamed, moved or deleted). It never adds one:
//   pnpm layers:prune
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type OldNames, pruneOldNames } from "../test/layers/old-names.ts";
import { findViolations } from "../test/layers/rules.ts";

const root = join(import.meta.dirname, "..");
const names = join(root, "test/layers-old-names.json");

const files: Record<string, string> = {};
for (const rel of readdirSync(join(root, "src"), { recursive: true })) {
  const file = `src/${String(rel).replaceAll("\\", "/")}`;
  if (file.endsWith(".ts")) {
    files[file] = readFileSync(join(root, file), "utf8");
  }
}
/** Unchanged content is left alone: Biome formats this file its own way. */
const write = (path: string, value: unknown) => {
  const before = JSON.stringify(JSON.parse(readFileSync(path, "utf8")));
  if (before === JSON.stringify(value)) return;
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

const oldNames: OldNames = JSON.parse(readFileSync(names, "utf8"));
const keptNames = pruneOldNames(findViolations(files), oldNames);
write(names, keptNames);
const count = (map: OldNames) => Object.values(map).flat().length;
console.log(
  `old names: removed ${count(oldNames) - count(keptNames)}, kept ${count(keptNames)}`,
);
