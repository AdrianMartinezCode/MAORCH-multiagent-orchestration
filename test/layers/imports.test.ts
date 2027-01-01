// What a file may import and call (imports.ts).
import { posix } from "node:path";
import { expect, it } from "vitest";
import { findViolations } from "./rules.ts";
import {
  COMMAND,
  DEMO,
  ENGINE,
  expectImports,
  G_COMMAND,
  G_IN,
  G_MODEL,
  G_OUT,
  G_PRIVATE,
  G_QUERY,
  IN,
  importing,
  MODEL,
  OTHER,
  OUT,
  PRIVATE,
  SHARED,
  TASK,
  THIRD,
  USE_CASE,
} from "./samples.ts";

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
        [PRIVATE, demoModel, IN, G_IN],
        [USE_CASE, main, OUT],
      ],
      [
        `${DEMO}/adapters/in/http/c.ts`,
        "",
        [IN, G_IN, `${DEMO}/ports/in/run-demo.port.ts`],
        [OUT, `${DEMO}/ports/out/a.gateway.ts`],
      ],
      [main, "", [USE_CASE, OUT], []],
    ],
    { [`${DEMO}/index.ts`]: 'export const f = { dependsOn: ["other"] };' },
  );
});

/**
 * Expects a file of `domain` to be refused every port of an entity, imported as
 * a value or as a type only.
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

it("adapters and outer layers reach only the files they may", () => {
  expectImports([
    ["src/features/types.ts", "", [MODEL, OUT, SHARED], [USE_CASE]],
    ["src/features/adapter-types.ts", "", ["src/adapters/in/cli/a.ts"], []],
    ["src/adapters/out/sqlite/a.ts", "", [ENGINE, PRIVATE, OUT], [USE_CASE]],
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

it("a feature's index imports only the features in its dependsOn", () => {
  expectImports([
    [
      `${DEMO}/index.ts`,
      'export const f = { dependsOn: ["other"] };',
      [`${DEMO}/commands/run-demo/a.ts`, `${OTHER}/commands/run-other/a.ts`],
      [
        `${THIRD}/commands/run-third/a.ts`,
        `${THIRD}/adapters/out/sqlite/a.ts`,
        `${THIRD}/domain/model/a.ts`,
        `${THIRD}/index.ts`,
      ],
    ],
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

it("core does not call performance.now()", () => {
  const core = [MODEL, ENGINE, SHARED];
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

it("a use case does not import another entity's repository", () => {
  const from = "src/core/task/commands/end-it/end-it.use-case.ts";
  const to = "src/core/approval/ports/out/approval.repository.ts";
  const files = {
    [from]: importing(from, [to]),
    [to]: "export interface ApprovalRepository {}",
  };
  expect(findViolations(files)).toContain(`import: ${from} -> ${to}`);
});
