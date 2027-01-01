import { expect, it } from "vitest";
import type { InstanceName } from "../../../src/core/worktree/domain/model/instance-name.ts";
import { FindTaskTreeUseCase } from "../../../src/core/worktree/queries/find-task-tree/find-task-tree.use-case.ts";
import { FindWorktreeHoldQuery } from "../../../src/core/worktree/queries/find-worktree-hold/find-worktree-hold.query.ts";
import { FindWorktreeHoldUseCase } from "../../../src/core/worktree/queries/find-worktree-hold/find-worktree-hold.use-case.ts";

const DAY = 86_400_000;
const name: InstanceName = {
  agent: "coder",
  thread: "t1",
  folder: "coder@t1",
  branch: "agent/coder@t1",
};
const none = { execute: () => [] };
const holdOf = new FindWorktreeHoldUseCase(
  none,
  { execute: () => null },
  new FindTaskTreeUseCase(none, none),
  none,
).execute(new FindWorktreeHoldQuery(20 * DAY));

it("holds an unknown item written to less than 14 days ago", () => {
  expect(holdOf(name, 7 * DAY)).toBe(
    "its task is unknown to this database and it changed less than 14 days ago",
  );
});

it("holds nothing of an unknown item left alone for 14 days", () => {
  expect(holdOf(name, 6 * DAY)).toBeNull();
});
