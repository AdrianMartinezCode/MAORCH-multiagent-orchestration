import { expect, it } from "vitest";
import { FindHuntOriginQuery } from "../../../src/core/worktree/queries/find-hunt-origin/find-hunt-origin.query.ts";
import { FindHuntOriginUseCase } from "../../../src/core/worktree/queries/find-hunt-origin/find-hunt-origin.use-case.ts";
import { FindTaskTreeUseCase } from "../../../src/core/worktree/queries/find-task-tree/find-task-tree.use-case.ts";

const none = { execute: () => [] };
const originOf = new FindHuntOriginUseCase(
  { execute: () => null },
  new FindTaskTreeUseCase(none, none),
  none,
).execute(new FindHuntOriginQuery());
const name = { folder: "f", branch: "agent/f" };

it("takes an unknown task or thread for a possible bug hunt's", () => {
  expect(originOf({ ...name, agent: "coder", thread: "task:x" })).toBe(
    "its task is unknown, so it may be a bug hunt's",
  );
  expect(originOf({ ...name, agent: "coder", thread: "t1" })).toBe(
    "its thread is unknown, so it may be a bug hunt's",
  );
});

it("knows a hunting agent's work without reading", () => {
  expect(originOf({ ...name, agent: "bug-crawler", thread: "t1" })).toBe(
    "its work is a bug hunt's",
  );
});
