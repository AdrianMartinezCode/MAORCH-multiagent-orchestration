// What a read of shape JSON gave, for the `shape-json*` tests.

import { expect } from "vitest";
import type { JsonRead } from "../../../../src/features/workflows/adapters/out/json/shape-json.mapper.ts";
import type { GraphProblem } from "../../../../src/features/workflows/domain/model/graph-check-problem.ts";

export function readValue<T>(read: JsonRead<T>): T {
  expect(read).not.toHaveProperty("problems");
  return (read as { readonly value: T }).value;
}

export function problemsOf<T>(read: JsonRead<T>): readonly GraphProblem[] {
  expect(read).not.toHaveProperty("value");
  return (read as { readonly problems: readonly GraphProblem[] }).problems;
}
