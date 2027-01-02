// A Claude turn stopped by the runner's turn timer gets the task one retry; a
// second timeout fails the task and keeps its worktree.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsAgentFolderReader as Agent } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { GitTaskBranchReader } from "../src/adapters/out/git/git-task-branch.reader.ts";
import { ensureWorktree, git } from "../src/adapters/out/git/worktree.ts";
import { DEFAULT_TIMEOUT_MS } from "../src/adapters/out/headless/default-timeout.ts";
import type { Caller } from "../src/core/shared/caller.ts";
import {
  RESUME_NOTE,
  TURN_TIMEOUT_MS,
} from "../src/core/task/domain/model/task-timeout.ts";
import { ReadTaskFeedQuery } from "../src/core/task/queries/read-task-feed/read-task-feed.query.ts";
import { ReadTaskFeedUseCase } from "../src/core/task/queries/read-task-feed/read-task-feed.use-case.ts";
import { dispatcherProcess } from "../src/main/engine.module.ts";
import type { Repositories } from "../src/main/repositories.ts";
import { fsProject } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { listInstances } from "./support/worktrees.ts";

const feedSince = (store: Repositories, caller: Caller, cursor: number) =>
  new ReadTaskFeedUseCase(store.tasks).execute(
    new ReadTaskFeedQuery(caller, cursor),
  );

import type { AgentRunner } from "../src/core/engine/agent.runner.ts";
import type { Message } from "../src/core/message/domain/model/message.ts";
import { Task } from "../src/core/task/domain/model/task.ts";
import { taskBody } from "../src/core/task/domain/model/task-notice.ts";
import type { TurnResult } from "../src/core/turn/domain/model/turn.ts";
import { systemClock } from "./clock.ts";
import { gitRepo } from "./git.ts";
import { Harness } from "./harness.ts";
import { prolog } from "./prolog.ts";
import { commitTurn, releaseOrCancelled, taskPorts } from "./support/tasks.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

const TIMEOUT = "claude timed out after 900000 ms";

/** The resume note a runner would give, from the task's events. */
async function noteFor(message: Message) {
  const { resumeNote } = await import(
    "../src/core/task/domain/model/task-timeout.ts"
  );
  const id = Task.idOf(message.thread);
  const timeouts = id ? h.store.tasks.eventsOfType(id, "run.timeout") : [];
  return resumeNote(timeouts, message.id);
}

type Step = (message: Message) => TurnResult;

/** What a runner reports when its own turn timer stopped the turn. */
const timesOut: Step = (m) =>
  releaseOrCancelled(h.store, m, TIMEOUT, { timedOut: true });
/** A release for any other reason. */
const releases =
  (error: string): Step =>
  (m) =>
    releaseOrCancelled(h.store, m, error);
const finishes: Step = (m) => {
  commitTurn(
    h.store,
    {
      trigger: m,
      agent: m.to,
      output: "All done.",
      toolCalls: [],
      outgoing: [],
    },
    taskPorts(h.store),
  );
  return { status: "done", output: "All done." };
};

/**
 * A dispatcher whose runner plays `steps` for the writer's deliveries, the
 * last one for every delivery after; other agents' messages just complete.
 */
function setup(
  steps: Step[],
  taskLimits: Record<string, number> = {},
  tasks = taskPorts(h.store),
) {
  const ids = ["writer", "lead"];
  const agents = new Map(
    ids.map((id) => [id, new Agent({ dir: h.writeAgent(id, []) })]),
  );
  const delivered: Message[] = [];
  const notes: (string | undefined)[] = [];
  const native: AgentRunner = {
    deliver: async (message) => {
      if (message.to !== "writer") {
        h.store.complete(message.id);
        return { status: "done" };
      }
      delivered.push(message);
      notes.push(await noteFor(message));
      const step = steps[delivered.length - 1] ?? steps.at(-1);
      return (step as Step)(message);
    },
  };
  const dispatcher = dispatcherProcess({
    clock: systemClock,
    store: h.store,
    tasks,
    agents: (id) => agents.get(id),
    // `claude-cli` too: a test may make the writer a Claude agent.
    runners: { native, "claude-cli": native },
    gate: prolog(join(h.root, "agents")).gate,
    taskLimits: () => taskLimits,
  });
  return { dispatcher, delivered, notes };
}

/** A task for the writer, with its first message queued in its thread. */
function startTask(by: Caller = "human") {
  const task = seedTask(h.store.tasks, {
    agent: "writer",
    requestedBy: by,
    input: "Draft the intro.",
    ...(by === "lead" && { replyThread: "t1" }),
  });
  const message = enqueue(h.store, {
    thread: task.thread,
    from: by,
    to: "writer",
    kind: "task",
    body: taskBody(task),
    hops: 0,
  });
  return { task, message };
}

const inbox = (who: string) =>
  h.store
    .threadMessages("t1")
    .filter((m) => m.to === who)
    .map((m) => m.body);
const timeouts = (id: string) =>
  h.store.tasks.events(id).filter((e) => e.type === "run.timeout");

describe("a timed-out turn is resumed once", () => {
  it("a single timeout resumes the message once, with a note, and the task completes", async () => {
    const { dispatcher, delivered, notes } = setup([timesOut, finishes]);
    const { task, message } = startTask();
    await dispatcher.runUntilIdle();

    expect(delivered.map((m) => m.id)).toEqual([message.id, message.id]);
    expect(notes[0]).toBeUndefined();
    expect(notes[1]).toContain("commit your work first");
    expect(notes[1]).toContain("short turns");
    expect(h.store.tasks.get(task.id)?.state).toBe("completed");
    expect(timeouts(task.id)).toMatchObject([
      {
        data: {
          messageId: message.id,
          agent: "writer",
          error: TIMEOUT,
          count: 1,
        },
      },
    ]);
  });

  it("the resumed message is claimed again when its agent is at max_concurrent_tasks 1", async () => {
    // Its own working task must not hold the slot it waits for (t_8880f11d).
    const { dispatcher, delivered } = setup([timesOut, finishes], {
      writer: 1,
    });
    const { task, message } = startTask();
    await dispatcher.runUntilIdle();

    expect(delivered.map((m) => m.id)).toEqual([message.id, message.id]);
    expect(h.store.get(message.id)?.status).toBe("done");
    expect(h.store.tasks.get(task.id)?.state).toBe("completed");
  });

  it("the first timeout tells an agent caller it was resumed, and the task keeps working", async () => {
    const { dispatcher } = setup([timesOut]);
    const { task } = startTask("lead");
    await dispatcher.runOnce();

    expect(inbox("lead")).toEqual([
      `Task ${task.id} (writer) timed out (${TIMEOUT}) and was resumed once. Nothing to do; it fails if it times out again.`,
    ]);
    expect(h.store.tasks.get(task.id)?.state).toBe("working");
  });

  it("a second timeout fails the message after two attempts and the task, and tells the caller", async () => {
    const { dispatcher, delivered } = setup([timesOut]);
    const { task, message } = startTask("lead");
    await dispatcher.runUntilIdle();

    expect(delivered).toHaveLength(2);
    expect(h.store.get(message.id)).toMatchObject({
      status: "failed",
      attempts: 2,
    });
    const failed = h.store.tasks.get(task.id);
    expect(failed?.state).toBe("failed");
    expect(failed?.error).toBe(`timed out twice: ${TIMEOUT}`);
    expect(timeouts(task.id).map((e) => e.data.count)).toEqual([1, 2]);
    expect(inbox("lead").at(-1)).toBe(
      `Task ${task.id} (writer) failed: timed out twice: ${TIMEOUT}`,
    );
  });

  it("a second timeout fails the task even while its thread has other work, and ends the subtasks", async () => {
    const { dispatcher } = setup([timesOut]);
    const { task } = startTask("lead");
    const other = enqueue(h.store, {
      thread: task.thread,
      from: "lead",
      to: "writer",
      kind: "tell",
      body: "also this",
      hops: 0,
    });
    const sub = seedTask(h.store.tasks, {
      agent: "helper",
      requestedBy: "writer",
      input: "look it up",
      parentTaskId: task.id,
      replyThread: task.thread,
    });
    moveTask(h.store.tasks, sub.id, "working");
    await dispatcher.runUntilIdle();

    expect(h.store.tasks.get(task.id)?.state).toBe("failed");
    expect(h.store.tasks.get(sub.id)?.state).toBe("canceled");
    expect(h.store.get(other.id)?.status).not.toBe("queued");
    expect(
      h.store.threadMessages(task.thread).filter((m) => m.status === "queued"),
    ).toEqual([]);
  });

  it("an outside caller reads both timeouts and the failure in its feed", async () => {
    const { dispatcher } = setup([timesOut]);
    const { task } = startTask("external:term");
    await dispatcher.runUntilIdle();

    const { lines } = feedSince(h.store, "external:term", 0);
    const head = `[writer · ${task.id}]`;
    expect(lines.filter((l) => l.includes("timed out"))).toEqual([
      `${head} timed out, resumed once: ${TIMEOUT}`,
      `${head} timed out again: ${TIMEOUT}`,
      `${head} failed: timed out twice: ${TIMEOUT}`,
    ]);
  });

  describe("a timeout on the last attempt is not a resume", () => {
    const steps = [releases("model down"), releases("model down"), timesOut];

    it("fails the task with the plain error, tells the caller, and says nothing about a resume", async () => {
      const { dispatcher, delivered } = setup(steps);
      const { task, message } = startTask("lead");
      await dispatcher.runUntilIdle();

      expect(delivered).toHaveLength(3);
      expect(h.store.get(message.id)).toMatchObject({
        status: "failed",
        attempts: 3,
      });
      expect(h.store.tasks.get(task.id)).toMatchObject({
        state: "failed",
        error: TIMEOUT,
      });
      expect(inbox("lead")).toEqual([
        `Task ${task.id} (writer) failed: ${TIMEOUT}`,
      ]);
      // The event stays, so the failed task keeps its worktree.
      expect(timeouts(task.id)).toMatchObject([
        { data: { messageId: message.id, error: TIMEOUT, resumed: false } },
      ]);
    });

    it("an outside caller's feed does not read it as resumed", async () => {
      const { dispatcher } = setup(steps);
      const { task } = startTask("external:term");
      await dispatcher.runUntilIdle();

      const lines = feedSince(h.store, "external:term", 0).lines;
      expect(lines.join("\n")).not.toContain("resumed");
      expect(lines.slice(-2)).toEqual([
        `[writer · ${task.id}] timed out, no attempts left: ${TIMEOUT}`,
        `[writer · ${task.id}] failed: ${TIMEOUT}`,
      ]);
    });

    it("sends no resume notice when the thread has other work and the task is working", async () => {
      // The task's own message fails its way; the other message just finishes.
      const mine = [releases("model down"), releases("model down"), timesOut];
      let own = 0;
      const { dispatcher } = setup([
        (m) => (m.kind === "task" ? (mine[own++] as Step)(m) : finishes(m)),
      ]);
      const { task } = startTask("lead");
      enqueue(h.store, {
        thread: task.thread,
        from: "lead",
        to: "writer",
        kind: "tell",
        body: "also this",
        hops: 0,
      });
      await dispatcher.runUntilIdle();

      expect(own).toBe(3);
      expect(inbox("lead").join("\n")).not.toContain("resumed");
    });
  });

  it("a release that is not a timeout is unchanged: three deliveries, no note, the last error", async () => {
    const { dispatcher, delivered, notes } = setup([releases("model down")]);
    const { task } = startTask("lead");
    await dispatcher.runUntilIdle();

    expect(delivered).toHaveLength(3);
    expect(notes).toEqual([undefined, undefined, undefined]);
    expect(h.store.tasks.events(task.id).map((e) => e.type)).not.toContain(
      "run.timeout",
    );
    expect(h.store.tasks.get(task.id)).toMatchObject({
      state: "failed",
      error: "model down",
    });
    expect(inbox("lead").at(-1)).toBe(
      `Task ${task.id} (writer) failed: model down`,
    );
  });
});

describe("the resume note", () => {
  it("takes its time limit from the runners' turn timer", () => {
    expect(TURN_TIMEOUT_MS).toBe(15 * 60 * 1000);
    expect(DEFAULT_TIMEOUT_MS).toBe(TURN_TIMEOUT_MS);
  });

  it.each([
    ["how long the turn ran", "stopped after 15 minutes"],
    ["that a second stop fails the task", "second stop fails the task"],
    ["not to start a full test run", "do not start a full test run"],
    [
      "to report now and name what was not run",
      "report now and say what you did not run",
    ],
  ])("says %s", (_, words) => {
    expect(RESUME_NOTE).toContain(words);
  });
});

/** Writes a Claude agent with these frontmatter lines and returns its id. */
function claudeAgent(id: string, ...lines: string[]) {
  const dir = join(h.root, "agents", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "agent.md"),
    `---\n${["route: claude-code", ...lines].join("\n")}\n---\nWork.\n`,
  );
  // A config the loader refuses fails the arrange, not the reader under test.
  specOf(id);
  return id;
}

const specOf = (id: string) =>
  new Agent({
    dir: join(h.root, "agents", id),
    memoryRoot: join(h.root, "data", "memory"),
  }).load();

/** Commits in `dir`; returns the commit as the reader lists it. */
function commit(dir: string, subject: string) {
  const who = ["-c", "user.email=t@t", "-c", "user.name=t"];
  git(dir, [...who, "commit", "--allow-empty", "-qm", subject]);
  return `${git(dir, ["rev-parse", "--short", "HEAD"])} ${subject}`;
}

describe("the branch of a task's agent, read from git", () => {
  const repo = () => join(h.root, "repo");
  const worktrees = () => join(h.root, "data", "worktrees");
  beforeEach(() => {
    gitRepo(repo());
  });

  const taskFor = (agent: string, workspace?: string) =>
    seedTask(h.store.tasks, {
      agent,
      requestedBy: "human",
      input: "x",
      ...(workspace && { workspace }),
    });
  const instantiated = () =>
    claudeAgent("res", "workspace: repo", "kind: instantiated");
  const unmerged = (task: ReturnType<typeof taskFor>) =>
    new GitTaskBranchReader(specOf).unmerged(task);

  it("lists the per-thread branch's commits, newest first", () => {
    const task = taskFor(instantiated());
    const dir = ensureWorktree("res", repo(), worktrees(), task.thread);
    const first = commit(dir, "first");
    const second = commit(dir, "second");

    expect(unmerged(task)).toEqual({
      branch: `agent/res@task@${task.id}`,
      commits: [second, first],
      total: 2,
    });
  });

  it("lists at most 10 commits and counts them all", () => {
    const task = taskFor(instantiated());
    const dir = ensureWorktree("res", repo(), worktrees(), task.thread);
    const all = Array.from({ length: 12 }, (_, i) => commit(dir, `c${i}`));

    const found = unmerged(task);
    expect(found?.commits).toEqual(all.reverse().slice(0, 10));
    expect(found?.total).toBe(12);
  });

  it("is null when the branch has no new commit", () => {
    const task = taskFor(instantiated());
    ensureWorktree("res", repo(), worktrees(), task.thread);
    expect(unmerged(task)).toBeNull();
  });

  it("is null when the repo has already merged the branch's commits", () => {
    const task = taskFor(instantiated());
    const dir = ensureWorktree("res", repo(), worktrees(), task.thread);
    commit(dir, "first");
    git(repo(), ["merge", "-q", `agent/res@task@${task.id}`]);
    expect(unmerged(task)).toBeNull();
  });

  it("is null when the branch was never created", () => {
    expect(unmerged(taskFor(instantiated()))).toBeNull();
  });

  it("reads agent/<agent> for a persistent agent in its default workspace", () => {
    const task = taskFor(claudeAgent("dev", "workspace: repo"));
    const first = commit(
      ensureWorktree("dev", repo(), worktrees()),
      "on the agent's branch",
    );

    expect(unmerged(task)).toEqual({
      branch: "agent/dev",
      commits: [first],
      total: 1,
    });
  });

  it("reads the per-thread branch of a persistent agent when the task names a workspace", () => {
    const other = gitRepo(join(h.root, "other"));
    const task = taskFor(claudeAgent("dev", "workspace: repo"), other);
    const first = commit(
      ensureWorktree("dev", other, worktrees(), task.thread),
      "in the named folder",
    );

    expect(unmerged(task)).toEqual({
      branch: `agent/dev@task@${task.id}`,
      commits: [first],
      total: 1,
    });
  });

  it("is null for an agent with no workspace", () => {
    // `workspaces` only: no default one, and this task names none.
    const task = taskFor(claudeAgent("dev", "workspaces: [repo]"));
    expect(unmerged(task)).toBeNull();
  });

  it("is null for an agent with worktree: false", () => {
    const task = taskFor(
      claudeAgent("dev", "workspace: repo", "worktree: false"),
    );
    commit(ensureWorktree("dev", repo(), worktrees()), "left from before");
    expect(unmerged(task)).toBeNull();
  });

  it("is null, without throwing, when the workspace is not a git repo", () => {
    mkdirSync(join(h.root, "plain"));
    const task = taskFor(claudeAgent("dev", "workspace: plain"));
    expect(unmerged(task)).toBeNull();
  });

  it("is null, without throwing, when the agent cannot be read", () => {
    const task = taskFor("res");
    const reader = new GitTaskBranchReader(() => {
      throw new Error("broken agent.md");
    });
    expect(reader.unmerged(task)).toBeNull();
  });
});

describe("a task that timed out twice says where its work is", () => {
  it("the caller reads the failure with the task's branch and its commit", async () => {
    const repo = gitRepo(join(h.root, "repo"));
    const tasks = taskPorts(
      h.store,
      undefined,
      undefined,
      new GitTaskBranchReader(specOf),
    );
    const { dispatcher } = setup([timesOut], {}, tasks);
    claudeAgent("writer", "workspace: repo", "kind: instantiated");
    const { task } = startTask("lead");
    const worktrees = join(h.root, "data", "worktrees");
    const done = commit(
      ensureWorktree("writer", repo, worktrees, task.thread),
      "draft the intro",
    );

    await dispatcher.runUntilIdle();

    expect(inbox("lead").at(-1)).toBe(
      `Task ${task.id} (writer) failed: timed out twice: ${TIMEOUT}\nBranch agent/writer@task@${task.id} has 1 commit its base does not have:\n- ${done}`,
    );
  });
});

describe("the worktree of a task that timed out twice is kept", () => {
  /** A task `res` ran in its own worktree, failed, with no work waiting. */
  function failedTask(id: string, timedOut: boolean) {
    const worktrees = join(h.root, "data", "worktrees");
    ensureWorktree("res", join(h.root, "repo"), worktrees, `task:${id}`);
    seedTask(h.store.tasks, {
      id,
      agent: "res",
      requestedBy: "human",
      input: "x",
    });
    moveTask(h.store.tasks, id, "working");
    if (timedOut) {
      h.store.tasks.append(id, "run.timeout", {
        messageId: "m1",
        agent: "res",
        error: TIMEOUT,
        count: 1,
      });
      h.store.tasks.append(id, "run.timeout", {
        messageId: "m1",
        agent: "res",
        error: TIMEOUT,
        count: 2,
      });
    }
    moveTask(h.store.tasks, id, "failed", { error: "boom" });
  }

  const instance = async (id: string) => {
    const found = (
      await listInstances({
        store: h.store,
        specs: fsProject(join(h.root, "agents")).agents.all(),
        worktreesDir: join(h.root, "data", "worktrees"),
      })
    ).find((i) => i.thread === `task:${id}`);
    if (!found) throw new Error(`no instance for ${id}`);
    return found;
  };

  beforeEach(() => {
    gitRepo(join(h.root, "repo"));
    mkdirSync(join(h.root, "agents", "res"), { recursive: true });
    writeFileSync(
      join(h.root, "agents", "res", "agent.md"),
      "---\nroute: claude-code\nworkspace: repo\nkind: instantiated\n---\nWork.\n",
    );
  });

  it("is kept though clean, idle and with nothing ahead", async () => {
    failedTask("t_0000dead", true);
    const i = await instance("t_0000dead");
    expect(i).toMatchObject({ dirty: false, ahead: 0, pending: 0 });
    expect(i.kept).toBe(true);
  });

  it("a task that failed without a timeout is not kept", async () => {
    failedTask("t_0000beef", false);
    const i = await instance("t_0000beef");
    expect(i).toMatchObject({ dirty: false, ahead: 0, pending: 0 });
    expect(i.workspace).not.toBeNull();
    expect(i.kept).toBe(false);
  });
});
