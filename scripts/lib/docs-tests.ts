/**
 * The tests `pnpm check:docs` runs (ADR 0211): each reads a root `*.md` file, a
 * file below `docs/`, `web/index.html` or `package.json`.
 * `test/setup-eval-reads.ts` fails a test file that reads one and is not here.
 */
export const DOCS_TESTS: readonly string[] = [
  // Reads two guides and an ADR.
  "test/bug-hunt-workflow.test.ts",
  // Reads the plan of the default workflows.
  "test/core/workflows/default-shapes-table.test.ts",
  // Reads package.json and the guide on rules.
  "test/golden-record.test.ts",
  // Reads docs/standards.
  "test/layers.test.ts",
  // Reads the guide on plugins.
  "test/plugins-docs.test.ts",
  // Reads package.json.
  "test/plugins-api.test.ts",
  // Lists docs/decisions, which the guard does not see.
  "test/rules-inventory.test.ts",
  // Reads the README and package.json to prove the reads are seen.
  "test/eval-reads-guard.test.ts",
];
