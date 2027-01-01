// One sample tree through every scan: imports, externals, calls, web.
import { expect, it } from "vitest";
import { findViolations } from "./rules.ts";

it("the scanner applies the rules table, comments and externals", () => {
  const files = {
    "src/loose.ts": 'import { a } from "./core/task/domain/model/a.ts";',
    "src/core/task/domain/model/a.ts": [
      'import { b } from "./b.ts";', // fine
      'import { p } from "../../commands/run-task/p.ts";', // domain -> command
      'import { fs } from "node:fs";', // not pure
      'import path from "node:path";', // fine
      "// import x from './../../../../main/x.ts'; Date.now()",
      "export const t = Date.now() + Math.random();",
      "export const d = new Date(0);", // has an argument: fine
      "export const n = new Date();",
      "setTimeout(() => {}, 1);",
      "setInterval(() => {}, 1);",
    ].join("\n"),
    "src/core/task/commands/run-task/p.ts": [
      'import { a } from "../../domain/model/a.ts";',
      'import { r } from "../../ports/out/task.repository.ts";',
      'import { reg } from "../../../../features/registry.ts";',
      'import type { M } from "../../../../features/adapter-types.ts";', // adapter slots
      'import { m } from "../../../../features/memory/domain/model/m.ts";', // not the bridge
      "const e = process.env.HOME;",
    ].join("\n"),
    "src/core/task/ports/out/task.repository.ts": [
      'import type { H } from "hono";',
      'import "../../../../adapters/out/sqlite/s.ts";',
      "export interface TaskRepository {}",
    ].join("\n"),
    "src/adapters/out/sqlite/s.ts": [
      'import Database from "better-sqlite3";',
      'import { a } from "../../../core/task/commands/run-task/p.ts";',
      'import { h } from "../../in/http/h.ts";', // another adapter: fine
      'import { s } from "./other.ts";',
      'import { r } from "../../../features/adapter-registry.ts";', // fine
      'import { z } from "../../../main/z.ts";', // adapters never import main
    ].join("\n"),
    "src/features/plans/commands/run-plan/t.ts": [
      'import { d } from "../../domain/model/d.ts";',
      'import { w } from "../../../workflows/domain/model/w.ts";', // dependsOn
      'import { q } from "../../../questions/domain/model/q.ts";', // not in dependsOn
      'import { e } from "../../adapters/out/sqlite/e.ts";', // command -> own adapters
    ].join("\n"),
    "src/features/plans/index.ts":
      'export const f = { dependsOn: ["workflows"] };',
    "src/contract/c.ts":
      'import type { A } from "../core/task/domain/model/a.ts";\nimport "node:path";',
    "src/sdk/s.ts": [
      'import type { R } from "../core/task/ports/in/create-task.port.ts";',
      'import "../core/task/commands/run-task/p.ts";',
    ].join("\n"),
    "src/main/m.ts": 'import "../adapters/out/sqlite/s.ts";\nimport "hono";',
    "src/features/types.ts": [
      'import type { A } from "../core/task/domain/model/a.ts";', // fine
      'import type { P } from "../core/task/commands/run-task/run-task.command.ts";', // fine
      'import { reg } from "./registry.ts";', // bridge to bridge: fine
      'import type { H } from "hono";', // core imports this file
      'import { e } from "./plans/adapters/out/sqlite/e.ts";', // a feature's own file
      'import type { M } from "./adapter-types.ts";', // adapter slots
    ].join("\n"),
    "web/src/w.ts": [
      'import type { C } from "../../src/contract/c.ts";',
      'import type { T } from "../../src/types.ts";',
      'import { x } from "./x.ts";',
    ].join("\n"),
  };
  const model = "src/core/task/domain/model/a.ts";
  const command = "src/core/task/commands/run-task/p.ts";
  const repository = "src/core/task/ports/out/task.repository.ts";
  const plan = "src/features/plans/commands/run-plan/t.ts";
  expect(findViolations(files)).toEqual([
    `call: ${command} -> process.env`,
    `call: ${model} -> Date.now()`,
    `call: ${model} -> Math.random()`,
    `call: ${model} -> new Date()`,
    `call: ${model} -> setInterval()`,
    `call: ${model} -> setTimeout()`,
    "external: src/contract/c.ts -> node:path",
    `external: ${model} -> node:fs`,
    `external: ${repository} -> hono`,
    "external: src/features/types.ts -> hono",
    "import: src/adapters/out/sqlite/s.ts -> src/main/z.ts",
    `import: ${command} -> src/features/adapter-types.ts`,
    `import: ${command} -> src/features/memory/domain/model/m.ts`,
    `import: ${model} -> ${command}`,
    `import: ${repository} -> src/adapters/out/sqlite/s.ts`,
    `import: ${plan} -> src/features/plans/adapters/out/sqlite/e.ts`,
    `import: ${plan} -> src/features/questions/domain/model/q.ts`,
    "import: src/features/types.ts -> src/features/adapter-types.ts",
    "import: src/features/types.ts -> src/features/plans/adapters/out/sqlite/e.ts",
    `import: src/sdk/s.ts -> ${command}`,
    "unplaced: src/loose.ts",
    "web: web/src/w.ts -> src/types.ts",
  ]);
});
