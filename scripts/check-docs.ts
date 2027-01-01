// `pnpm check:docs` (ADR 0211): the checks a docs-only change needs, without
// the full suite. It refuses any other change.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { outsideDocsOnly } from "./lib/docs-only.ts";
import { DOCS_TESTS } from "./lib/docs-tests.ts";

const ROOT = join(import.meta.dirname, "..");

function refuse(why: string): never {
  console.error(`check:docs: ${why}\nRun pnpm check instead.`);
  process.exit(1);
}

function outside(): string[] {
  try {
    return outsideDocsOnly(ROOT);
  } catch (error) {
    refuse(`cannot compare with origin/main. ${(error as Error).message}`);
  }
}

const files = outside();
if (files.length > 0) {
  refuse(`this is not a docs-only change:\n  ${files.join("\n  ")}`);
}

// With test files named, `pnpm test` takes no lock.
for (const step of [
  ["typecheck"],
  ["lint"],
  ["build:web"],
  ["test", ...DOCS_TESTS],
]) {
  const { status } = spawnSync("pnpm", step, { cwd: ROOT, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}
