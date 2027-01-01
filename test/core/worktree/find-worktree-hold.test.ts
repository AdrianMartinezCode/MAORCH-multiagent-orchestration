import { expect, it } from "vitest";
import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { InstanceName } from "../../../src/core/worktree/domain/model/instance-name.ts";
import { FindTaskTreeUseCase } from "../../../src/core/worktree/queries/find-task-tree/find-task-tree.use-case.ts";
import { FindWorktreeHoldQuery } from "../../../src/core/worktree/queries/find-worktree-hold/find-worktree-hold.query.ts";
import { FindWorktreeHoldUseCase } from "../../../src/core/worktree/queries/find-worktree-hold/find-worktree-hold.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aTask } from "../fakes/a-task.ts";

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

const NOW = 20 * DAY;
const at = (ms: number) => new Date(ms).toISOString();
const done = (over: Partial<Task> = {}) =>
  aTask({ state: "completed", updatedAt: at(0), ...over });

/** The hold of the folder, and how often its messages were read. No tree: unknown. */
function held(seen: {
  tree?: Task[];
  open?: Task[];
  messages?: StoredMessage[];
  lastWrite?: number;
}) {
  const { tree = [], open = [], messages = [], lastWrite = 0 } = seen;
  let reads = 0;
  const hold = new FindWorktreeHoldUseCase(
    { execute: () => open },
    { execute: () => tree[0] ?? null },
    { execute: () => () => tree },
    {
      execute: () => {
        reads++;
        return messages;
      },
    },
  ).execute(new FindWorktreeHoldQuery(NOW))(name, lastWrite);
  return { hold, reads };
}

it("holds the tree an eval started, before its busy task", () => {
  const tree = [aTask(), done({ id: "t_2", requestedBy: "evals:judge" })];
  expect(held({ tree }).hold).toBe("its task tree was started by evals:judge");
});

it("holds for a non-final task in the tree, without reading messages", () => {
  const tree = [done(), aTask({ id: "t_2" })];
  expect(held({ tree, messages: [aMessage()] })).toEqual({
    hold: "task t_2 in its tree is working",
    reads: 0,
  });
});

it.each(["queued", "claimed"] as const)("holds for a %s message", (status) => {
  expect(held({ messages: [aMessage({ status })] }).hold).toBe(
    `a message in its thread is ${status}`,
  );
});

it.each([
  { input: "look at agent/coder@t1." },
  { workspace: "/w/coder@t1/src" },
])("holds for an open task that names the folder: %o", (over) => {
  const open = [aTask({ id: "t_9", ...over })];
  expect(held({ open }).hold).toBe("open task t_9 names coder@t1");
});

it("is not named by a longer name", () => {
  const open = [
    aTask({ input: "coder@t12 xcoder@t1", workspace: "/w/coder@t1-old" }),
  ];
  expect(held({ open }).hold).toBeNull();
});

it("holds a known item until exactly 3 days after the last write", () => {
  const tree = [done()];
  expect(held({ tree, lastWrite: NOW - 3 * DAY + 1 }).hold).toBe(
    "its branch or folder was written less than 3 days ago",
  );
  expect(held({ tree, lastWrite: NOW - 3 * DAY }).hold).toBeNull();
});

it("says the tree changed only when it is newer than the last write", () => {
  const tree = [done({ updatedAt: at(NOW - DAY) })];
  expect(held({ tree, lastWrite: NOW - 2 * DAY }).hold).toBe(
    "its task tree changed less than 3 days ago",
  );
  expect(held({ tree, lastWrite: NOW - DAY }).hold).toBe(
    "its branch or folder was written less than 3 days ago",
  );
});

it("holds an unknown item with a recent message", () => {
  const messages = [aMessage({ status: "done", createdAt: at(NOW - DAY) })];
  expect(held({ messages }).hold).toBe(
    "its task is unknown to this database and it changed less than 14 days ago",
  );
});

it("ignores the dates of messages for a known task", () => {
  const messages = [aMessage({ status: "done", createdAt: at(NOW - DAY) })];
  expect(held({ tree: [done()], messages }).hold).toBeNull();
});
