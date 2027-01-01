// The list of old names (old-names.ts).
import { expect, it } from "vitest";
import { applyOldNames, pruneOldNames } from "./old-names.ts";
import { findViolations } from "./rules.ts";
import { TASK } from "./samples.ts";

const STORE = "src/adapters/out/sqlite/sqlite-store.ts";
const CLOCK = "src/adapters/out/system/clock.ts";
/** Two moved adapters that keep their old names. */
const MOVED = {
  [STORE]: "export class SqliteStore {}",
  [CLOCK]: "export class SystemClock {}",
};

it("an old name listed for its file is not reported", () => {
  const response = "src/adapters/out/sqlite/a.response.ts";
  const port = `${TASK}/ports/in/a.ts`;
  const files = { ...MOVED, [response]: "", [port]: "" };
  const listed = {
    [STORE]: ["banned: store"],
    [CLOCK]: ["naming: Clock"],
    [response]: ["suffix: response"],
    [port]: ["folder: port"],
  };
  expect(applyOldNames(findViolations(files), listed)).toEqual([]);
});

it("a violation that is not listed is still reported, in a listed file too", () => {
  const files = {
    ...MOVED,
    [STORE]: "export class SqliteStore {}\nexport class RowManager {}",
  };
  const listed = { [STORE]: ["banned: store"] };
  expect(applyOldNames(findViolations(files), listed)).toEqual([
    `banned: ${STORE} -> manager`,
    `naming: ${CLOCK} -> Clock`,
  ]);
});

it("a listed old name that no violation matches is reported as gone", () => {
  const listed = {
    [STORE]: ["banned: store", "banned: manager"],
    [CLOCK]: ["naming: Clock"],
    "src/adapters/out/sqlite/gone.ts": ["banned: store"],
  };
  const files = { ...MOVED, [CLOCK]: "export class Clock {}" };
  expect(applyOldNames(findViolations(files), listed)).toEqual([
    "old-name-gone: src/adapters/out/sqlite/gone.ts -> banned: store",
    `old-name-gone: ${STORE} -> banned: manager`,
    `old-name-gone: ${CLOCK} -> naming: Clock`,
  ]);
});

it("a listed import, external or call does not hide the violation", () => {
  const file = `${TASK}/domain/model/a.ts`;
  const source =
    'import "../../ports/in/b.port.ts";\nimport "zod";\nDate.now();';
  const files = { [file]: source };
  const entries = [
    "call: Date.now()",
    "external: zod",
    `import: ${TASK}/ports/in/b.port.ts`,
  ];
  const violations = findViolations(files);
  expect(violations).toHaveLength(entries.length);
  expect(applyOldNames(violations, { [file]: entries })).toEqual(
    [
      ...violations,
      ...entries.map((entry) => `old-name-gone: ${file} -> ${entry}`),
    ].sort(),
  );
});

it("an import of another entity's out port can wait, except from a domain", () => {
  const port = "src/core/message/ports/out/message.queue.ts";
  const useCase = `${TASK}/commands/a/a.use-case.ts`;
  const domain = `${TASK}/domain/model/a.ts`;
  const line = (file: string) => `import: ${file} -> ${port}`;
  const listed = (file: string) =>
    applyOldNames([line(file)], { [file]: [`import: ${port}`] });
  expect(listed(useCase)).toEqual([]);
  expect(listed(domain)).toContain(line(domain));
});

it("pruning old names keeps only the entries that still match", () => {
  const listed = {
    [STORE]: ["banned: store", "banned: manager"],
    [CLOCK]: ["naming: OldClock"],
    "src/adapters/out/sqlite/gone.ts": ["banned: store"],
  };
  expect(pruneOldNames(findViolations(MOVED), listed)).toEqual({
    [STORE]: ["banned: store"],
  });
});

it("pruning old names never adds one", () => {
  const listed = { [STORE]: ["banned: store"] };
  expect(pruneOldNames(findViolations(MOVED), listed)).toEqual(listed);
  expect(pruneOldNames(findViolations(MOVED), {})).toEqual({});
});

it("pruning old names drops the kinds that cannot be allowed", () => {
  const file = `${TASK}/domain/model/a.ts`;
  const violations = findViolations({ [file]: 'import "zod";\nDate.now();' });
  const listed = { [file]: ["call: Date.now()", "external: zod"] };
  expect(pruneOldNames(violations, listed)).toEqual({});
});
