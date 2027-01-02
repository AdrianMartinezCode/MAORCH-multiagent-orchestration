import { expect, it } from "vitest";
import { FailTaskRunCommand } from "../../../src/core/task/commands/fail-task-run/fail-task-run.command.ts";
import { setup } from "./setup.ts";

const arrange = (attempts: number) => {
  const s = setup();
  s.task("a");
  const m = s.message("a", { attempts });
  const timeout = () =>
    s.failRun.execute(new FailTaskRunCommand(m, "released", "slow", true));
  return { s, m, timeout };
};

it("tells the caller the task resumed after the first timeout", () => {
  const { s, timeout } = arrange(1);
  timeout();
  expect(s.tasks.get("a")?.state).toBe("working");
  expect(s.events.emitted).toHaveLength(1);
  const [first] = s.events.emitted;
  expect(first?.type === "message_queued" && first.message.body).toContain(
    "was resumed once",
  );
});

it("fails the task on the second timeout, emitting cancels before the notice", () => {
  const { s, timeout } = arrange(1);
  timeout();
  s.task("b", "working", { parentTaskId: "a" });
  s.message("b");
  s.message("a");
  s.events.emitted.length = 0;
  timeout();
  expect(s.tasks.get("a")?.error).toBe("timed out twice: slow");
  expect(s.events.emitted.map((e) => e.type)).toEqual([
    "thread_cancelled",
    "thread_cancelled",
    "message_queued",
  ]);
});

const TWO_COMMITS = {
  branch: "agent/worker@task@a",
  commits: ["bbb2222 second", "aaa1111 first"],
  total: 2,
};
const NAMED =
  "timed out twice: slow\nBranch agent/worker@task@a has 2 commits its base does not have:\n- bbb2222 second\n- aaa1111 first";

/** The task's error after two timeouts, with `branch` as its git branch. */
const timedOutTwiceWith = (branch: typeof TWO_COMMITS | null) => {
  const { s, timeout } = arrange(1);
  s.branches.branch = branch;
  timeout();
  timeout();
  return { s, error: s.tasks.get("a")?.error };
};

it("names the task's branch and its commits when it fails on the second timeout", () => {
  expect(timedOutTwiceWith(TWO_COMMITS).error).toBe(NAMED);
});

it("tells the caller the branch in the failure notice", () => {
  const { s } = timedOutTwiceWith(TWO_COMMITS);
  const last = s.events.emitted.at(-1);
  expect(last?.type === "message_queued" && last.message.body).toBe(
    `Task a (worker) failed: ${NAMED}`,
  );
});

it("says 1 commit in the singular", () => {
  const { error } = timedOutTwiceWith({
    ...TWO_COMMITS,
    commits: ["aaa1111 first"],
    total: 1,
  });
  expect(error).toBe(
    "timed out twice: slow\nBranch agent/worker@task@a has 1 commit its base does not have:\n- aaa1111 first",
  );
});

it("ends with how many commits it did not list", () => {
  const commits = Array.from({ length: 10 }, (_, i) => `sha${i} commit ${i}`);
  const { error } = timedOutTwiceWith({ ...TWO_COMMITS, commits, total: 12 });
  expect(error).toBe(
    [
      "timed out twice: slow",
      "Branch agent/worker@task@a has 12 commits its base does not have:",
      ...commits.map((c) => `- ${c}`),
      "and 2 more",
    ].join("\n"),
  );
});

it("leaves the error as it was when there is no branch to name", () => {
  expect(timedOutTwiceWith(null).error).toBe("timed out twice: slow");
});

it("names no branch for a timeout on the last attempt, which is not a second one", () => {
  const { s, timeout } = arrange(3);
  s.branches.branch = TWO_COMMITS;
  timeout();
  expect(s.tasks.get("a")).toMatchObject({ state: "failed", error: "slow" });
});

it("fails the message and the task on the last attempt", () => {
  const { s, m } = arrange(3);
  s.failRun.execute(new FailTaskRunCommand(m, "released", "boom"));
  expect(m.status).toBe("failed");
  expect(s.tasks.get("a")).toMatchObject({ state: "failed", error: "boom" });
});
