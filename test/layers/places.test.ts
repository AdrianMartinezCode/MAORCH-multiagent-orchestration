// Where a file sits (places.ts).
import { expect, it } from "vitest";
import { classify } from "./places.ts";
import { findViolations } from "./rules.ts";
import {
  DEMO,
  ENGINE,
  G_QUERY,
  MODEL,
  OUT,
  SHARED,
  USE_CASE,
} from "./samples.ts";

it("classifies paths into layers", () => {
  const layer = (f: string) => classify(f).layer;
  expect(layer("src/core/task/domain/model/x.ts")).toBe("domain");
  expect(layer("src/features/memory/adapters/out/sqlite/x.ts")).toBe(
    "adapters",
  );
  expect(layer("src/features/memory/index.ts")).toBe("feature-index");
  expect(layer("src/features/memory/notes.module.ts")).toBe("feature-index");
  expect(layer("src/features/registry.ts")).toBe("bridge");
  expect(layer("src/features/adapter-types.ts")).toBe("adapter-bridge");
  expect(layer("src/features/adapter-registry.ts")).toBe("adapter-bridge");
  expect(layer("src/main/feature-list.ts")).toBe("main");
  expect(layer("src/features/memory/files.ts")).toBe("unplaced");
  expect(layer("src/main/repositories.ts")).toBe("main");
  expect(layer("src/adapters/out/sqlite/rows.ts")).toBe("adapters");
  expect(layer("src/act.ts")).toBe("unplaced");
});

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

it.each([
  "src/core/domain/a.ts",
  "src/core/domain/model/a.ts",
  "src/core/app/a.ts",
  "src/core/app/queries/find-a/a.ts",
  "src/ports/a.ts",
  "src/adapters/sqlite/a.ts",
  `${DEMO}/app/a.ts`,
  `${DEMO}/domain/a.ts`,
  `${DEMO}/ports/a.ts`,
  `${DEMO}/adapters/a.ts`,
])("a file in the old layout is unplaced: %s", (file) => {
  expect(findViolations({ [file]: "" })).toEqual([`unplaced: ${file}`]);
});
