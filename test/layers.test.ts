// The layer and naming rules of docs/standards (ADR 0206) and, for the files
// not migrated yet, of ADR 0142; test/layers/rules.ts describes both. Every
// `src/**/*.ts` is classified by its path and `web/src` may import only
// `src/contract/`. Any violation fails, an unplaced file included.
// Scan limits: static specifiers only (scripts/lib/specifiers.ts), banned
// calls and exported names by text with comments removed; computed imports
// need review.
import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { expect, it } from "vitest";
import {
  type AppPair,
  applyOldNames,
  classify,
  findViolations,
  legacyViolations,
  missingTests,
  type OldNames,
  PORT_KINDS,
  pruneLegacy,
  pruneOldNames,
  stalePairs,
} from "./layers/rules.ts";

const root = join(import.meta.dirname, "..");

/** `src/**\/*.ts` and `web/src/**\/*.{ts,tsx}` as repo-relative path to source. */
function sources(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [dir, ext] of [
    ["src", /\.ts$/],
    ["web/src", /\.tsx?$/],
  ] as const) {
    for (const rel of readdirSync(join(root, dir), { recursive: true })) {
      const file = `${dir}/${String(rel).replaceAll("\\", "/")}`;
      if (ext.test(file)) out[file] = readFileSync(join(root, file), "utf8");
    }
  }
  return out;
}

it("no file breaks a layer rule", () => {
  const list = join(root, "test/layers-old-names.json");
  const listed: OldNames = JSON.parse(readFileSync(list, "utf8"));
  expect(
    applyOldNames(findViolations(sources()), listed),
    "layer violations; `pnpm layers:prune` drops fixed entries",
  ).toEqual([]);
});

it("the legacy files are exactly the listed ones", () => {
  const list = join(root, "test/layers-legacy.json");
  const listed: string[] = JSON.parse(readFileSync(list, "utf8"));
  expect(
    legacyViolations(sources(), listed),
    "new code follows docs/standards; `pnpm layers:prune` drops moved files",
  ).toEqual([]);
});

it("every use case has a test under its entity", () => {
  const tests = readdirSync(join(root, "test/core"), { recursive: true }).map(
    (rel) => `test/core/${String(rel).replaceAll("\\", "/")}`,
  );
  expect(missingTests(sources(), tests)).toEqual([]);
});

it("every listed legacy app import is still used", () => {
  expect(stalePairs(sources()), "remove it from LEGACY_APP_IMPORTS").toEqual(
    [],
  );
});

it("the scanner applies the rules table, comments and externals", () => {
  const files = {
    "src/loose.ts": 'import { a } from "./core/domain/a.ts";',
    "src/core/domain/a.ts": [
      'import { b } from "./b.ts";', // fine
      'import { p } from "../app/p.ts";', // domain -> app
      'import { fs } from "node:fs";', // not pure
      'import path from "node:path";', // fine
      "// import x from './../../main/x.ts'; Date.now()",
      "export const t = Date.now() + Math.random();",
      "export const d = new Date(0);", // has an argument: fine
      "export const n = new Date();",
      "setTimeout(() => {}, 1);",
      "setInterval(() => {}, 1);",
    ].join("\n"),
    "src/core/app/p.ts": [
      'import { a } from "../domain/a.ts";',
      'import { r } from "../../ports/r.ts";',
      'import { reg } from "../../features/registry.ts";',
      'import type { M } from "../../features/adapter-types.ts";', // adapter slots
      'import { m } from "../../features/memory/app/m.ts";', // not the bridge
      "const e = process.env.HOME;",
    ].join("\n"),
    "src/ports/r.ts":
      'import type { H } from "hono";\nimport "../adapters/sql/s.ts";',
    "src/adapters/sql/s.ts": [
      'import Database from "better-sqlite3";',
      'import { a } from "../../core/app/p.ts";',
      'import { h } from "../http/h.ts";', // another adapter: fine
      'import { s } from "./other.ts";',
      'import { r } from "../../features/adapter-registry.ts";', // fine
      'import { z } from "../../main/z.ts";', // adapters never import main
      'import { t } from "../../features/plans/app/t.ts";', // not the bridge
    ].join("\n"),
    "src/features/plans/app/t.ts": [
      'import { d } from "../domain/d.ts";',
      'import { w } from "../../workflows/domain/w.ts";', // dependsOn
      'import { q } from "../../questions/domain/q.ts";', // not in dependsOn
      'import { e } from "../adapters/e.ts";', // app -> own adapters
    ].join("\n"),
    "src/features/plans/index.ts":
      'export const f = { dependsOn: ["workflows"] };',
    "src/contract/c.ts":
      'import type { A } from "../core/domain/a.ts";\nimport "node:path";',
    "src/sdk/s.ts":
      'import type { R } from "../ports/r.ts";\nimport "../core/app/p.ts";',
    "src/main/m.ts": 'import "../adapters/sql/s.ts";\nimport "hono";',
    "src/features/types.ts": [
      'import type { A } from "../core/domain/a.ts";', // fine
      'import type { P } from "../core/app/p.ts";', // fine
      'import { reg } from "./registry.ts";', // bridge to bridge: fine
      'import type { H } from "hono";', // core imports this file
      'import { e } from "./plans/adapters/e.ts";', // a feature's own file
      'import type { M } from "./adapter-types.ts";', // adapter slots
    ].join("\n"),
    "web/src/w.ts": [
      'import type { C } from "../../src/contract/c.ts";',
      'import type { T } from "../../src/types.ts";',
      'import { x } from "./x.ts";',
    ].join("\n"),
  };
  expect(findViolations(files)).toEqual([
    "call: src/core/app/p.ts -> process.env",
    "call: src/core/domain/a.ts -> Date.now()",
    "call: src/core/domain/a.ts -> Math.random()",
    "call: src/core/domain/a.ts -> new Date()",
    "call: src/core/domain/a.ts -> setInterval()",
    "call: src/core/domain/a.ts -> setTimeout()",
    "external: src/contract/c.ts -> node:path",
    "external: src/core/domain/a.ts -> node:fs",
    "external: src/features/types.ts -> hono",
    "external: src/ports/r.ts -> hono",
    "import: src/adapters/sql/s.ts -> src/features/plans/app/t.ts",
    "import: src/adapters/sql/s.ts -> src/main/z.ts",
    "import: src/core/app/p.ts -> src/features/adapter-types.ts",
    "import: src/core/app/p.ts -> src/features/memory/app/m.ts",
    "import: src/core/domain/a.ts -> src/core/app/p.ts",
    "import: src/features/plans/app/t.ts -> src/features/plans/adapters/e.ts",
    "import: src/features/plans/app/t.ts -> src/features/questions/domain/q.ts",
    "import: src/features/types.ts -> src/features/adapter-types.ts",
    "import: src/features/types.ts -> src/features/plans/adapters/e.ts",
    "import: src/ports/r.ts -> src/adapters/sql/s.ts",
    "import: src/sdk/s.ts -> src/core/app/p.ts",
    "unplaced: src/loose.ts",
    "web: web/src/w.ts -> src/types.ts",
  ]);
});

it("classifies paths into layers", () => {
  const layer = (f: string) => classify(f).layer;
  expect(layer("src/core/domain/x.ts")).toBe("domain");
  expect(layer("src/features/memory/adapters/x.ts")).toBe("adapters");
  expect(layer("src/features/memory/index.ts")).toBe("feature-index");
  expect(layer("src/features/memory/notes.module.ts")).toBe("feature-index");
  expect(layer("src/features/registry.ts")).toBe("bridge");
  expect(layer("src/features/adapter-types.ts")).toBe("adapter-bridge");
  expect(layer("src/features/adapter-registry.ts")).toBe("adapter-bridge");
  expect(layer("src/main/feature-list.ts")).toBe("main");
  expect(layer("src/features/memory/files.ts")).toBe("unplaced");
  expect(layer("src/main/store.ts")).toBe("main");
  expect(layer("src/adapters/out/sqlite/rows.ts")).toBe("adapters");
  expect(layer("src/act.ts")).toBe("unplaced");
  expect(layer("src/core/app/plugins-env.ts")).toBe("app");
});

const TASK = "src/core/task";
const GATE = "src/core/gate";
const DEMO = "src/features/demo";
const OTHER = "src/features/other"; // in demo's dependsOn
const THIRD = "src/features/third"; // not in it

const SHARED = "src/core/shared/a.ts";
const ENGINE = "src/core/engine/a.ts";
const MODEL = `${TASK}/domain/model/task.ts`;
const IN = `${TASK}/ports/in/create-task.port.ts`;
const OUT = `${TASK}/ports/out/task.repository.ts`;
const UC = `${TASK}/commands/create-task`;
const COMMAND = `${UC}/create-task.command.ts`;
const USE_CASE = `${UC}/create-task.use-case.ts`;
const PRIVATE = `${UC}/a.ts`;
const G_MODEL = `${GATE}/domain/model/gate.ts`;
const G_IN = `${GATE}/ports/in/open-gate.port.ts`;
const G_OUT = `${GATE}/ports/out/gate.repository.ts`;
const G_COMMAND = `${GATE}/commands/open-gate/open-gate.command.ts`;
const G_QUERY = `${GATE}/queries/find-gate/find-gate.query.ts`;
const G_PRIVATE = `${GATE}/commands/open-gate/a.ts`;

/** A source that imports each of `targets`, written as `file` would. */
function importing(file: string, targets: string[]): string {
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
function expectImports(rows: Row[], extra: Record<string, string> = {}) {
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
function expectNames(kind: string, rows: [string, string, string][]) {
  const files = Object.fromEntries(
    rows.map(([file, decl]) => [file, decl && `export ${decl};`]),
  );
  const expected = rows.flatMap(([file, , detail]) =>
    detail ? [`${kind}: ${file} -> ${detail}`] : [],
  );
  expect(findViolations(files)).toEqual(expected.sort());
}

it("classifies entity-first paths into layers", () => {
  const cases = {
    [SHARED]: "shared",
    [ENGINE]: "engine",
    [MODEL]: "domain",
    [OUT]: "ports",
    [USE_CASE]: "commands",
    [G_QUERY]: "queries",
    [`${DEMO}/commands/run-demo/a.ts`]: "commands",
    [`${DEMO}/adapters/out/sqlite/a.ts`]: "adapters",
    "src/adapters/in/http/a.ts": "adapters",
    "src/core/task/x.ts": "unplaced",
  };
  const got = Object.keys(cases).map((file) => [file, classify(file).layer]);
  expect(Object.fromEntries(got)).toEqual(cases);
});

it("new-layout files import only what their layer may", () => {
  const registry = "src/features/registry.ts";
  const demoModel = `${DEMO}/domain/model/demo.ts`;
  const adapter = "src/adapters/out/sqlite/a.ts";
  const main = "src/main/a.ts";
  expectImports(
    [
      ["src/core/shared/b.ts", "", [SHARED, MODEL], [IN, OUT, ENGINE, adapter]],
      [
        `${TASK}/domain/model/a.ts`,
        "",
        [SHARED, MODEL, G_MODEL],
        [IN, COMMAND, ENGINE],
      ],
      [
        OUT,
        "export interface TaskRepository {}",
        [SHARED, G_MODEL, COMMAND, `${TASK}/ports/out/task.reader.ts`],
        [G_COMMAND, G_OUT, USE_CASE, adapter],
      ],
      [
        IN,
        "export interface CreateTaskPort extends UseCase<CreateTaskCommand, void> {}",
        [],
        [OUT],
      ],
      [
        USE_CASE,
        "export class CreateTaskUseCase implements CreateTaskPort {}",
        [SHARED, MODEL, IN, OUT, COMMAND, PRIVATE, registry, G_MODEL].concat([
          G_IN,
          G_COMMAND,
          G_QUERY,
        ]),
        [G_OUT, G_PRIVATE, `${TASK}/commands/close-task/a.ts`, ENGINE].concat([
          adapter,
          demoModel,
        ]),
      ],
      [`${TASK}/queries/find-task/a.ts`, "", [OUT, G_IN], [G_OUT]],
      [
        "src/core/engine/b.ts",
        "",
        [ENGINE, SHARED, G_MODEL, G_OUT, G_COMMAND, registry],
        [G_PRIVATE, USE_CASE, adapter, demoModel],
      ],
      [
        `${DEMO}/commands/run-demo/a.ts`,
        "",
        [demoModel, G_IN, `${OTHER}/domain/model/a.ts`],
        [
          G_OUT,
          `${OTHER}/ports/out/a.gateway.ts`,
          `${THIRD}/domain/model/a.ts`,
          `${DEMO}/adapters/out/sqlite/a.ts`,
        ],
      ],
      [
        `${DEMO}/adapters/out/sqlite/b.ts`,
        "",
        [OUT, ENGINE, demoModel],
        [USE_CASE, main],
      ],
      [
        "src/adapters/in/http/a.ts",
        "",
        [PRIVATE, demoModel, IN, "src/ports/a.ts"],
        [USE_CASE, main, OUT],
      ],
      [
        `${DEMO}/adapters/in/http/c.ts`,
        "",
        [IN, "src/ports/a.ts", `${DEMO}/ports/legacy.ts`],
        [OUT, `${DEMO}/ports/out/a.gateway.ts`],
      ],
      [main, "", [USE_CASE, OUT], []],
    ],
    { [`${DEMO}/index.ts`]: 'export const f = { dependsOn: ["other"] };' },
  );
});

/**
 * Expects a file of `domain` to be refused every port, those of src/ports and
 * those of an entity, imported as a value or as a type only.
 */
function expectNoPorts(domain: string) {
  const file = `${domain}/model/x.ts`;
  const typed = `${domain}/model/y.ts`;
  const gate = "src/core/gate/ports/out/action.policy.ts";
  const rel = posix.relative(posix.dirname(typed), gate);
  const files = {
    [file]: importing(file, [gate, IN, OUT]),
    [typed]: `import type { ActionPolicy } from "${rel}";`,
  };
  expect(findViolations(files)).toEqual(
    [
      `import: ${file} -> ${gate}`,
      `import: ${file} -> ${IN}`,
      `import: ${file} -> ${OUT}`,
      `import: ${typed} -> ${gate}`,
    ].sort(),
  );
}

it("a migrated entity's domain imports no port", () => {
  expectNoPorts(`${TASK}/domain`);
});

it("a migrated feature's domain imports no port", () => {
  expectNoPorts(`${DEMO}/domain`);
});

it("legacy and outer layers reach only the new files they may", () => {
  expectImports([
    ["src/core/domain/a.ts", "", [MODEL, IN, OUT, SHARED], [USE_CASE, ENGINE]],
    ["src/core/app/a.ts", "", [IN, OUT, SHARED, ENGINE], [USE_CASE, PRIVATE]],
    ["src/ports/a.ts", "", [MODEL, OUT], [USE_CASE, ENGINE]],
    [`${DEMO}/app/a.ts`, "", [IN, OUT, SHARED], [USE_CASE, PRIVATE]],
    ["src/features/types.ts", "", [MODEL, OUT, SHARED], [USE_CASE]],
    ["src/features/adapter-types.ts", "", ["src/adapters/in/cli/a.ts"], []],
    ["src/adapters/sqlite/a.ts", "", [ENGINE, PRIVATE, OUT], [USE_CASE]],
    ["src/contract/a.ts", "", [MODEL, IN, COMMAND, SHARED], [OUT, USE_CASE]],
    ["src/sdk/a.ts", "", [MODEL, IN, SHARED], [OUT, USE_CASE]],
  ]);
});

it("a feature's index imports its own use cases, and no others", () => {
  const own = `${DEMO}/commands/run-demo/run-demo.use-case.ts`;
  const dep = `${OTHER}/commands/run-other/run-other.use-case.ts`;
  expectImports([
    [
      `${DEMO}/index.ts`,
      'export const f = { dependsOn: ["other"] };',
      [own],
      [dep, USE_CASE],
    ],
    ["src/main/a.ts", "", [own, dep, USE_CASE], []],
  ]);
});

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

it("new core imports legacy app only through a listed pair", () => {
  const listed = "src/core/app/listed.ts";
  const unlisted = "src/core/app/unlisted.ts";
  const targets = ["src/core/domain/a.ts", "src/ports/a.ts", listed, unlisted];
  const files = { [PRIVATE]: importing(PRIVATE, targets) };
  expect(findViolations(files, [[PRIVATE, listed]])).toEqual([
    `import: ${PRIVATE} -> ${unlisted}`,
  ]);
});

it("new core folders take no impure externals or calls", () => {
  const source = 'import "node:path";\nimport "zod";\nDate.now();';
  const port = `${TASK}/ports/out/unit-of-work.ts`;
  const core = [
    SHARED,
    ENGINE,
    MODEL,
    PRIVATE,
    `${TASK}/queries/find-task/a.ts`,
    `${DEMO}/domain/model/a.ts`,
  ];
  const files: Record<string, string> = {
    "src/adapters/in/http/a.ts": source,
    [port]: `${source}\nexport interface UnitOfWork {}`,
  };
  for (const file of core) files[file] = source;
  const expected = [...core, port].flatMap((file) => [
    `call: ${file} -> Date.now()`,
    `external: ${file} -> zod`,
  ]);
  expect(findViolations(files)).toEqual(expected.sort());
});

it("a suffix must be known and sit in its folder", () => {
  // [file, its export, the refused suffix or "" when the file is fine]
  expectNames("suffix", [
    ["src/core/shared/a.thing.ts", "", "thing"],
    ["src/core/shared/a.port.ts", "interface APort", "port"],
    ["src/core/shared/a.request.ts", "class ARequest", "request"],
    ["src/core/shared/a.mapper.ts", "", "mapper"],
    ["src/core/shared/a.process.ts", "class AProcess", "process"],
    [
      "src/core/shared/a.domain-service.ts",
      "class ADomainService",
      "domain-service",
    ],
    ["src/core/shared/a.module.ts", "const aModule = 1", "module"],
    ["src/core/engine/a.error.ts", "class AError", "error"],
    ["src/core/engine/a.route.ts", "", "route"],
    ["src/core/engine/a.routes.ts", "", "routes"],
    ["src/core/engine/a.use-case.ts", "class AUseCase", "use-case"],
    [
      `${TASK}/queries/create-task/create-task.command.ts`,
      "class CreateTaskCommand",
      "command",
    ],
    [
      `${TASK}/commands/find-task/find-task.query.ts`,
      "class FindTaskQuery",
      "query",
    ],
    [
      `${TASK}/queries/find-task/task.repository.ts`,
      "interface TaskRepository",
      "repository",
    ],
    ["src/adapters/out/sqlite/b.response.ts", "type BResponse = 1", "response"],
    ["src/core/shared/b.error.ts", "class BError", ""],
    ["src/core/shared/b.clock.ts", "interface BClock", ""],
    ["src/core/engine/b.process.ts", "class BProcess", ""],
    ["src/core/shared/c.registry.ts", "class CRegistry", "registry"],
    ["src/core/engine/c.registry.ts", "class CRegistry", ""],
    ["src/core/engine/b.gateway.ts", "interface BGateway", ""],
    [`${TASK}/domain/model/a.domain-service.ts`, "class ADomainService", ""],
    ["src/adapters/out/sqlite/a.repository.ts", "class ARepository", ""],
    ["src/adapters/out/sqlite/a.mapper.ts", "", ""],
    ["src/adapters/in/http/a.route.ts", "", ""],
    ["src/adapters/in/http/a.tool.ts", "", ""],
    ["src/adapters/in/http/a/a.routes.ts", "", ""],
    ["src/adapters/in/mcp/a/a.tools.ts", "", ""],
    ["src/adapters/in/http/a.cli.ts", "", ""],
    ["src/adapters/in/http/a.request.ts", "class ARequest", ""],
    ["src/adapters/in/http/a.response.ts", "type AResponse = 1", ""],
    ["src/main/task.module.ts", "const taskModule = 1", ""],
    ["src/main/demo.module.ts", "function demoModule() {}", ""],
    ["src/adapters/in/mcp/a.args.ts", "", ""],
    ["src/core/shared/a.args.ts", "", "args"],
    ["src/core/engine/a.response.ts", "type AResponse = 1", ""],
  ]);
});

it("a folder requires its kind of file, reported instead of the suffix", () => {
  // [file, its export, what the folder needs or "" when the file is fine]
  expectNames("folder", [
    [`${TASK}/ports/in/a.ts`, "", "port"],
    [`${TASK}/ports/in/b.repository.ts`, "interface BRepository", "port"],
    [`${TASK}/ports/out/a.ts`, "", "port kind"],
    [`${TASK}/ports/out/b.port.ts`, "interface BPort", "port kind"],
    [`${TASK}/domain/errors/a.ts`, "", "error"],
    [`${TASK}/domain/model/b.error.ts`, "class BError", "no suffix"],
    [`${TASK}/domain/model/c.thing.ts`, "", "no suffix"],
    [`${UC}/close-task.command.ts`, "class CloseTaskCommand", "create-task"],
    [
      `${UC}/other.use-case.ts`,
      "class OtherUseCase implements OtherPort {}",
      "create-task",
    ],
    [
      `${TASK}/queries/find-task/list-task.query.ts`,
      "class ListTaskQuery",
      "find-task",
    ],
    [`${TASK}/ports/out/unit-of-work.ts`, "interface UnitOfWork", ""],
    [`${TASK}/ports/out/clock.ts`, "interface Clock", ""],
    [`${TASK}/domain/errors/c.error.ts`, "class CError", ""],
    [MODEL, "", ""],
    [COMMAND, "class CreateTaskCommand", ""],
  ]);
});

it("a file exports the name its basename says", () => {
  const files = {
    [USE_CASE]: "export class CreateTask implements CreateTaskPort {}",
    [OUT]: "export class Other {}",
    [`${TASK}/ports/out/unit-of-work.ts`]: "export {};",
    [`${TASK}/domain/errors/a.error.ts`]: "export type AError = string;",
    "src/main/task.module.ts": "export class TaskModule {}",
    "src/adapters/in/http/a.route.ts": "export {};",
  };
  expect(findViolations(files)).toEqual(
    [
      `naming: ${USE_CASE} -> CreateTaskUseCase`,
      `naming: ${TASK}/domain/errors/a.error.ts -> AError`,
      `naming: ${OUT} -> TaskRepository`,
      `naming: ${TASK}/ports/out/unit-of-work.ts -> UnitOfWork`,
      "naming: src/main/task.module.ts -> taskModule",
    ].sort(),
  );
});

it("banned words are reported in files, folders and exported types", () => {
  const files = {
    "src/core/shared/task-manager.ts": "",
    "src/core/shared/utils.ts": "",
    "src/core/shared/helpers/a.ts": "",
    "src/core/shared/handlers/task-handler.ts": "export class TaskHandler {}",
    "src/adapters/out/sqlite/task-store.ts": "",
    [SHARED]: [
      "export class TaskStarter {}",
      "export interface GateProcessor {}",
      "export type TaskServiceImpl = string;",
      "export interface ITaskRepository {}",
      "export class IdGenerator {}", // no I prefix
      "export class LimitsDomainService {}", // a domain service
    ].join("\n"),
  };
  expect(findViolations(files)).toEqual(
    [
      "banned: src/adapters/out/sqlite/task-store.ts -> store",
      `banned: ${SHARED} -> I prefix`,
      `banned: ${SHARED} -> impl`,
      `banned: ${SHARED} -> processor`,
      `banned: ${SHARED} -> service`,
      `banned: ${SHARED} -> starter`,
      "banned: src/core/shared/handlers/task-handler.ts -> handler",
      "banned: src/core/shared/helpers/a.ts -> helper",
      "banned: src/core/shared/task-manager.ts -> manager",
      "banned: src/core/shared/utils.ts -> util",
    ].sort(),
  );
});

it("the port kinds are the ones components.md lists for out ports", () => {
  const doc = readFileSync(join(root, "docs/standards/components.md"), "utf8");
  const section = doc.split("\n## Out ports")[1]?.split("\n## ")[0] ?? "";
  const kinds = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .flatMap((line) => [
      ...(line.split("|")[1] ?? "").matchAll(/\*\*(\w+)\*\*/g),
    ])
    .map((match) => match[1]);
  expect(PORT_KINDS).toEqual(kinds);
});

it("the legacy list matches the legacy-layout files and their roots", () => {
  const files = {
    "src/core/domain/a.ts": "",
    "src/core/app/a.ts": "",
    "src/ports/a.ts": "",
    "src/adapters/sqlite/a.ts": "",
    [`${DEMO}/domain/a.ts`]: "",
    [`${DEMO}/adapters/out/x/y.ts`]: "",
    [MODEL]: "",
  };
  const listed = [
    "src/core/domain/a.ts",
    "src/core/app/a.ts",
    "src/adapters/sqlite/a.ts",
    "src/core/domain/gone.ts",
    MODEL,
  ];
  const roots = [
    "src/core/domain",
    "src/core/app",
    "src/ports",
    `${DEMO}/domain`,
    `${DEMO}/adapters`,
  ];
  expect(legacyViolations(files, listed, roots)).toEqual([
    "legacy-gone: src/core/domain/gone.ts",
    `legacy-gone: ${MODEL}`,
    `legacy-new: ${DEMO}/domain/a.ts`,
    "legacy-new: src/ports/a.ts",
    `legacy-root-empty: ${DEMO}/adapters`,
    "legacy-root-missing: src/adapters/sqlite/a.ts",
  ]);
});

it("a pair that no new file needs for legacy app is stale", () => {
  const used = "src/core/app/used.ts";
  const unused = "src/core/app/unused.ts";
  const legacy = "src/core/app/old.ts";
  const demo = `${DEMO}/commands/run-demo/a.ts`;
  const demoApp = `${DEMO}/app/used.ts`;
  const files = {
    [PRIVATE]: importing(PRIVATE, [used, "src/core/domain/a.ts"]),
    [demo]: importing(demo, [demoApp]),
    [legacy]: importing(legacy, [used]),
  };
  const pairs: AppPair[] = [
    [PRIVATE, used],
    [demo, demoApp],
    [PRIVATE, unused], // not imported
    [PRIVATE, "src/core/domain/a.ts"], // not app
    [legacy, used], // not from a new file
    [G_PRIVATE, used], // no such file
  ];
  expect(stalePairs(files, pairs)).toEqual(
    [
      `stale-pair: ${G_PRIVATE} -> ${used}`,
      `stale-pair: ${legacy} -> ${used}`,
      `stale-pair: ${PRIVATE} -> ${unused}`,
      `stale-pair: ${PRIVATE} -> src/core/domain/a.ts`,
    ].sort(),
  );
});

it("a use case imports another entity's repository only when listed", () => {
  const from = "src/core/task/commands/end-it/end-it.use-case.ts";
  const to = "src/core/approval/ports/out/approval.repository.ts";
  const files = {
    [from]: importing(from, [to]),
    [to]: "export interface ApprovalRepository {}",
  };
  const line = `import: ${from} -> ${to}`;
  expect(findViolations(files, [])).toContain(line);
  expect(findViolations(files, [[from, to]])).not.toContain(line);
  expect(stalePairs(files, [[from, to]])).toEqual([]);
});

it("pruning keeps only the listed files that are still legacy", () => {
  const files = {
    "src/ports/a.ts": "",
    "src/core/domain/unlisted.ts": "",
    [MODEL]: "",
  };
  const listed = ["src/ports/a.ts", "src/core/domain/gone.ts", MODEL];
  expect(pruneLegacy(files, listed)).toEqual(["src/ports/a.ts"]);
});

it("a use case of the engine is a folder with its command and its port", () => {
  const folder = "src/core/engine/end-turn";
  const port = `${folder}/end-turn.port.ts`;
  const command = `${folder}/end-turn.command.ts`;
  const useCase = `${folder}/end-turn.use-case.ts`;
  const route = "src/adapters/in/http/turn/end-turn.route.ts";
  const files = {
    [port]:
      "export interface EndTurnPort extends UseCase<EndTurnCommand, void> {}",
    [command]: "export class EndTurnCommand {}",
    [useCase]: "export class EndTurnUseCase implements EndTurnPort {}",
    [route]: importing(route, [port, command, useCase]),
    "src/core/engine/other/end-turn.command.ts":
      "export class EndTurnCommand {}",
  };
  expect(findViolations(files)).toEqual([
    "folder: src/core/engine/other/end-turn.command.ts -> other",
    `import: ${route} -> ${useCase}`,
  ]);
  expect(missingTests(files, [])).toEqual([
    `untested: ${useCase} -> test/core/engine/end-turn.test.ts`,
  ]);
});

it("a class in commands, queries or engine needs a kind suffix", () => {
  expectNames("suffix", [
    [`${UC}/create-task.ts`, "class CreateTask {}", "none"],
    ["src/core/engine/dispatcher.ts", "class Dispatcher {}", "none"],
    [
      `${TASK}/queries/find-task/find-task.ts`,
      "default abstract class {}",
      "none",
    ],
    [`${DEMO}/commands/run-demo/run-demo.ts`, "class RunDemo {}", "none"],
    [`${UC}/a.ts`, "function run() {}", ""],
    ["src/core/engine/b.ts", "type B = string", ""],
    [`${TASK}/queries/find-task/c.ts`, "const c = 1", ""],
  ]);
});

it("a feature's index imports only the features in its dependsOn", () => {
  expectImports([
    [
      `${DEMO}/index.ts`,
      'export const f = { dependsOn: ["other"] };',
      [`${DEMO}/app/a.ts`, `${OTHER}/app/a.ts`],
      [
        `${THIRD}/app/a.ts`,
        `${THIRD}/adapters/out/sqlite/a.ts`,
        `${THIRD}/domain/model/a.ts`,
        `${THIRD}/index.ts`,
      ],
    ],
  ]);
});

it("an entity folder in core is singular", () => {
  const files = {
    "src/core/tasks/domain/model/a.ts": "",
    "src/core/metrics/domain/model/a.ts": "", // the exception
    "src/core/access/domain/model/a.ts": "", // ends in ss
    "src/core/task/domain/model/a.ts": "",
  };
  expect(findViolations(files)).toEqual([
    "folder: src/core/tasks/domain/model/a.ts -> singular",
  ]);
});

it("a port in ports/out names no technology", () => {
  const sqlite = `${TASK}/ports/out/sqlite-task.repository.ts`;
  const openai = `${TASK}/ports/out/model.gateway.ts`;
  const prolog = `${GATE}/ports/out/prolog.gateway.ts`;
  const files = {
    "src/adapters/out/sqlite/a.ts": "",
    "src/adapters/out/openai/a.ts": "",
    [sqlite]: "export interface SqliteTaskRepository {}",
    [openai]:
      "export interface ModelGateway {}\nexport type OpenAiOptions = string;",
    [prolog]: "export interface PrologGateway {}",
    [OUT]: "export interface TaskRepository {}",
    // `memory` is the feature's name too.
    "src/adapters/out/memory/a.ts": "",
    "src/features/memory/ports/out/memory-change.repository.ts":
      "export interface MemoryChangeRepository {}",
    // An adapter may name its technology.
    "src/adapters/out/sqlite/sqlite-task.repository.ts":
      "export class SqliteTaskRepository {}",
  };
  expect(findViolations(files)).toEqual(
    [
      `banned: ${sqlite} -> sqlite`,
      `banned: ${openai} -> openai`,
      `banned: ${prolog} -> prolog`,
    ].sort(),
  );
});

const STORE_PORT = "src/main/store.ts";

it("an entry point in an entity folder imports no store", () => {
  const route = "src/adapters/in/http/task/a.ts";
  const tool = "src/adapters/in/mcp/task/b.ts";
  const reader = "src/adapters/in/http/task/c.ts";
  const flat = "src/adapters/in/http/x-route.ts";
  const files = {
    [route]: importing(route, [STORE_PORT]),
    [tool]: importing(tool, [STORE_PORT]),
    [reader]: importing(reader, ["src/core/shared/clock.ts"]),
    [flat]: importing(flat, [STORE_PORT]),
  };
  expect(storeViolations(files)).toEqual([
    `store: ${route} -> ${STORE_PORT}`,
    `store: ${tool} -> ${STORE_PORT}`,
  ]);
});

/** Without the `import:` line an adapter also gets for naming `main`. */
const storeViolations = (files: Record<string, string>) =>
  findViolations(files).filter((v) => !v.startsWith("import:"));

it("a store import can be listed as an old name until it is gone", () => {
  const file = "src/adapters/in/http/task/a.ts";
  const listed = { [file]: [`store: ${STORE_PORT}`] };
  const using = { [file]: importing(file, [STORE_PORT]) };
  expect(applyOldNames(storeViolations(using), listed)).toEqual([]);
  expect(applyOldNames(findViolations({ [file]: "" }), listed)).toEqual([
    `old-name-gone: ${file} -> store: ${STORE_PORT}`,
  ]);
});

it("only main and adapters/out import an adapter's repository", () => {
  const repository = "src/adapters/out/definitions/fs-agent.repository.ts";
  const from = (file: string) =>
    findViolations({ [file]: importing(file, [repository]) }).filter((v) =>
      v.startsWith("repository:"),
    );
  for (const file of [
    "src/adapters/in/cli/gate/gate.commands.ts",
    "src/features/evals/adapters/in/cli/cli.ts",
  ]) {
    expect(from(file)).toEqual([`repository: ${file} -> ${repository}`]);
  }
  expect(from("src/main/agent.module.ts")).toEqual([]);
  expect(from("src/adapters/out/definitions/agents.ts")).toEqual([]);
});

it("no mcp file answers a question as the human", () => {
  const question = "src/core/question";
  const files3 = (useCase: string) => [
    `${question}/ports/in/${useCase}.port.ts`,
    `${question}/commands/${useCase}/${useCase}.command.ts`,
    `${question}/commands/${useCase}/${useCase}.use-case.ts`,
  ];
  const refused = [
    ...files3("answer-question"),
    ...files3("confirm-answer"),
  ].sort();
  const mcp = "src/adapters/in/mcp/question/a.ts";
  const typed = "src/adapters/in/mcp/b.ts";
  const http = "src/adapters/in/http/question/a.ts";
  const files = {
    [mcp]: importing(mcp, [...refused, ...files3("relay-answer")]),
    [typed]: refused
      .map((target) => {
        const rel = posix.relative(posix.dirname(typed), target);
        return `import type { A } from "./${rel}";`;
      })
      .join("\n"),
    [http]: importing(http, refused),
  };
  // A use case import already breaks the `import` rule; not asserted here.
  const got = findViolations(files).filter(
    (line) => !(line.startsWith("import: ") && line.endsWith(".use-case.ts")),
  );
  expect(got).toEqual(
    [mcp, typed]
      .flatMap((file) =>
        refused.map((target) => `outside-answer: ${file} -> ${target}`),
      )
      .sort(),
  );
});

it("only the cli and main change who an outside caller is", () => {
  const entity = "src/core/external-caller";
  const files3 = (useCase: string) => [
    `${entity}/ports/in/${useCase}.port.ts`,
    `${entity}/commands/${useCase}/${useCase}.command.ts`,
    `${entity}/commands/${useCase}/${useCase}.use-case.ts`,
  ];
  const refused = [
    "grant-approvals",
    "trust-answers",
    "add-external-caller",
    "remove-external-caller",
  ]
    .flatMap(files3)
    .sort();
  const anyone = [
    `${entity}/ports/in/find-external-caller.port.ts`,
    `${entity}/queries/find-external-caller/find-external-caller.query.ts`,
    ...files3("authenticate-external-caller"),
  ];
  const http = "src/adapters/in/http/external-caller/a.ts";
  const mcp = "src/adapters/in/mcp/external-caller/b.ts";
  const cli = "src/adapters/in/cli/external-caller/c.ts";
  const main = "src/main/a.ts";
  const own = `${entity}/commands/grant-approvals/grant-approvals.use-case.ts`;
  const [ownPort = "", ownCommand = ""] = files3("grant-approvals");
  const others = files3("trust-answers").slice(0, 2);
  const files = {
    [http]: importing(http, [...refused, ...anyone]),
    [mcp]: importing(mcp, [...refused, ...anyone]),
    [cli]: importing(cli, refused),
    [main]: importing(main, refused),
    [own]: `${importing(own, [ownPort, ownCommand, ...others])}\nexport class GrantApprovalsUseCase implements GrantApprovalsPort {}`,
  };
  // A use case import already breaks the `import` rule; not asserted here.
  const got = findViolations(files).filter(
    (line) => !(line.startsWith("import: ") && line.endsWith(".use-case.ts")),
  );
  expect(got).toEqual(
    [
      ...[http, mcp].flatMap((file) =>
        refused.map((target) => `outside-grant: ${file} -> ${target}`),
      ),
      ...others.map((target) => `outside-grant: ${own} -> ${target}`),
    ].sort(),
  );
});

it("an entry point sits in the folder of the entity that owns it", () => {
  const http = "src/adapters/in/http";
  const mcp = "src/adapters/in/mcp";
  const cli = "src/adapters/in/cli";
  // [entry point, its owner when it sits elsewhere, "" when it is fine]
  const rows: [string, string][] = [
    [`${http}/task/list-agents.route.ts`, "agent"],
    [`${mcp}/agent/list-agents.tool.ts`, ""],
    // The use case of that name wins over the word `task`.
    [`${mcp}/agent/resolve-task-target.tool.ts`, ""],
    [`${http}/agent/stream-task.route.ts`, "task"],
    [`${http}/task/stream-task.route.ts`, ""],
    [`${http}/agent/stream-tasks.route.ts`, "task"],
    [`${http}/agent/task.routes.ts`, "task"],
    [`${mcp}/task/agent.tools.ts`, "agent"],
    [`${cli}/task/list-agents.cli.ts`, "agent"],
    [`${http}/agent/health.route.ts`, ""], // names no entity
    [`${http}/gate/agent-task.route.ts`, ""], // names two: undecided
  ];
  const request = `${http}/task/list-agents.request.ts`; // no entry point
  const files: Record<string, string> = {
    [`${TASK}/queries/list-tasks/a.ts`]: "",
    "src/core/agent/queries/list-agents/a.ts": "",
    "src/core/agent/queries/resolve-task-target/a.ts": "",
    [request]: "export class ListAgentsRequest {}",
  };
  for (const [file] of rows) files[file] = "";
  const expected = rows.flatMap(([file, owner]) =>
    owner ? [`entity: ${file} -> ${owner}`] : [],
  );
  expect(findViolations(files)).toEqual(expected.sort());
});

it("a use case implements its in port", () => {
  expectNames("implements", [
    [USE_CASE, "class CreateTaskUseCase {}", "Port"],
    [
      `${TASK}/commands/drop-task/drop-task.use-case.ts`,
      "class DropTaskUseCase implements Disposable {}",
      "Port",
    ],
    [
      `${TASK}/commands/close-task/close-task.use-case.ts`,
      "class CloseTaskUseCase implements CloseTaskPort {}",
      "",
    ],
    [
      `${TASK}/queries/find-task/find-task.use-case.ts`,
      "class FindTaskUseCase\n  implements\n    FindTaskPort\n{}",
      "",
    ],
  ]);
});

it("an in port extends UseCase of a command or a query", () => {
  const port = (name: string) => `${TASK}/ports/in/${name}.port.ts`;
  expectNames("extends", [
    [IN, "interface CreateTaskPort {}", "UseCase"],
    [
      port("drop-task"),
      "interface DropTaskPort extends UseCase<string, void> {}",
      "UseCase",
    ],
    [
      port("close-task"),
      "interface CloseTaskPort extends UseCase<CloseTaskCommand, void> {}",
      "",
    ],
    [
      port("find-task"),
      "interface FindTaskPort extends UseCase<FindTaskQuery, Task> {}",
      "",
    ],
    [
      port("list-tasks"),
      "interface ListTasksPort\n  extends UseCase<\n    ListTasksQuery,\n    Task[]\n  > {}",
      "",
    ],
  ]);
});

it("a use case without a test is reported", () => {
  const query = `${TASK}/queries/find-task/find-task.use-case.ts`;
  const files = { [USE_CASE]: "", [query]: "", [COMMAND]: "" };
  expect(missingTests(files, [])).toEqual([
    `untested: ${USE_CASE} -> test/core/task/create-task.test.ts`,
    `untested: ${query} -> test/core/task/find-task.test.ts`,
  ]);
});

it("a use case with a test under its entity is not reported", () => {
  const tests = ["test/core/task/create-task.test.ts"];
  expect(missingTests({ [USE_CASE]: "" }, tests)).toEqual([]);
});

it("a test in another entity's folder does not count", () => {
  const tests = ["test/core/gate/create-task.test.ts"];
  expect(missingTests({ [USE_CASE]: "" }, tests)).toEqual([
    `untested: ${USE_CASE} -> test/core/task/create-task.test.ts`,
  ]);
});

it("a feature's use case is tested under the feature's id", () => {
  const file = `${DEMO}/commands/run-demo/run-demo.use-case.ts`;
  expect(missingTests({ [file]: "" }, [])).toEqual([
    `untested: ${file} -> test/core/demo/run-demo.test.ts`,
  ]);
  const tests = ["test/core/demo/run-demo.test.ts"];
  expect(missingTests({ [file]: "" }, tests)).toEqual([]);
});

it("core does not call performance.now()", () => {
  const core = [MODEL, ENGINE, "src/core/domain/a.ts"];
  const files = Object.fromEntries(
    [...core, "src/adapters/in/http/a.ts"].map((file) => [
      file,
      "performance.now();",
    ]),
  );
  expect(findViolations(files)).toEqual(
    core.map((file) => `call: ${file} -> performance.now()`).sort(),
  );
});
