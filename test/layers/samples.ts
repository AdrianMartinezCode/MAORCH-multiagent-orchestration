// The sample paths and the two table checks the layer rule tests share.
import { posix } from "node:path";
import { expect } from "vitest";
import { findViolations } from "./rules.ts";

export const TASK = "src/core/task";
export const GATE = "src/core/gate";
export const DEMO = "src/features/demo";
export const OTHER = "src/features/other"; // in demo's dependsOn
export const THIRD = "src/features/third"; // not in it

export const SHARED = "src/core/shared/a.ts";
export const ENGINE = "src/core/engine/a.ts";
export const MODEL = `${TASK}/domain/model/task.ts`;
export const IN = `${TASK}/ports/in/create-task.port.ts`;
export const OUT = `${TASK}/ports/out/task.repository.ts`;
export const UC = `${TASK}/commands/create-task`;
export const COMMAND = `${UC}/create-task.command.ts`;
export const USE_CASE = `${UC}/create-task.use-case.ts`;
export const PRIVATE = `${UC}/a.ts`;
export const G_MODEL = `${GATE}/domain/model/gate.ts`;
export const G_IN = `${GATE}/ports/in/open-gate.port.ts`;
export const G_OUT = `${GATE}/ports/out/gate.repository.ts`;
export const G_COMMAND = `${GATE}/commands/open-gate/open-gate.command.ts`;
export const G_QUERY = `${GATE}/queries/find-gate/find-gate.query.ts`;
export const G_PRIVATE = `${GATE}/commands/open-gate/a.ts`;

/** A source that imports each of `targets`, written as `file` would. */
export function importing(file: string, targets: string[]): string {
  return targets
    .map((target) => {
      const rel = posix.relative(posix.dirname(file), target);
      return `import "${rel.startsWith(".") ? rel : `./${rel}`}";`;
    })
    .join("\n");
}

/** `[importer, its export, targets it may import, targets it may not]`. */
type Row = [string, string, string[], string[]];

/** Expects exactly the refused imports of `rows` to be reported. */
export function expectImports(rows: Row[], extra: Record<string, string> = {}) {
  const files = { ...extra };
  for (const [file, decl, may, mayNot] of rows) {
    files[file] = `${importing(file, [...may, ...mayNot])}\n${decl}`;
  }
  const refused = rows.flatMap(([file, , , mayNot]) =>
    mayNot.map((target) => `import: ${file} -> ${target}`),
  );
  expect(findViolations(files)).toEqual(refused.sort());
}

/** Files that each export `decl`, and the `kind:` lines for the refused ones. */
export function expectNames(kind: string, rows: [string, string, string][]) {
  const files = Object.fromEntries(
    rows.map(([file, decl]) => [file, decl && `export ${decl};`]),
  );
  const expected = rows.flatMap(([file, , detail]) =>
    detail ? [`${kind}: ${file} -> ${detail}`] : [],
  );
  expect(findViolations(files)).toEqual(expected.sort());
}
