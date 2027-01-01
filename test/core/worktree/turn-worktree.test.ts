import { describe, expect, it } from "vitest";
import {
  turnWorktree,
  worktreeName,
  worktreeThread,
} from "../../../src/core/worktree/domain/model/instance-name.ts";

const own = { ownWorktree: true };
const shared = { ownWorktree: false };

describe("turnWorktree", () => {
  it.each([
    ["a toolless agent", {}, true, own, null],
    [
      "a toolless instantiated agent",
      { kind: "instantiated" },
      true,
      null,
      null,
    ],
    ["an agent with worktree: false", { worktree: false }, false, own, null],
    ["a task's own worktree", {}, false, own, { thread: "t1" }],
    [
      "an instantiated agent in a shared workspace",
      { kind: "instantiated" },
      false,
      shared,
      { thread: "t1" },
    ],
    [
      "an instantiated agent with no workspace",
      { kind: "instantiated" },
      false,
      null,
      { thread: "t1" },
    ],
    [
      "a static agent in a shared workspace",
      { kind: "static" },
      false,
      shared,
      { thread: undefined },
    ],
    [
      "a static agent with no workspace",
      {},
      false,
      null,
      { thread: undefined },
    ],
  ] as const)("picks the worktree of %s", (_, spec, toolless, ws, expected) => {
    expect(turnWorktree(spec, toolless, ws, "t1")).toStrictEqual(expected);
  });
});

it("names a worktree from the domain", () => {
  expect(worktreeName("coder", "task:t_1")).toStrictEqual({
    folder: "coder@task@t_1",
    branch: "agent/coder@task@t_1",
  });
});

it("picks the thread of a worktree from the domain", () => {
  expect(worktreeThread({}, own, "t1")).toBe("t1");
  expect(worktreeThread({}, shared, "t1")).toBeUndefined();
});
