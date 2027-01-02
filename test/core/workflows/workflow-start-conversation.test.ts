// A run begun outside a task, on the real stack: the weekly schedule of
// `eval-lead`, and a person who writes to `ops`.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { enqueue } from "../../support/messages.ts";
import { seedTask } from "../../support/seed-task.ts";
import { edge, endStep, step } from "./support/engine-run.ts";
import {
  type Finish,
  type ShapeStack,
  shapeStack,
} from "./support/shape-stack.ts";

const SLOW = { timeout: 300_000 };
const ENDED = "which was opened from this conversation";

const health = {
  check: {
    outcome: "act",
    outputs: { actions: "Cancel one task.", autonomous: true },
  },
  act: { outcome: "done", outputs: { done: "Canceled it." } },
};

const startHealth = (budget_usd = 5) => ({
  action: "start",
  shape: "server-health",
  parameters: { symptom: "A task is stuck." },
  budget_usd,
});

const write = (h: ShapeStack, from: string, to: string, body: string) =>
  enqueue(h.store, {
    thread: "chat-1",
    from: from as "human",
    to,
    kind: "tell",
    body,
    hops: 0,
  });

const opened = (h: ShapeStack) =>
  h.store.tasks.openedFrom(
    h.sql<{ thread: string }>(
      "SELECT reply_thread AS thread FROM tasks WHERE reply_thread IS NOT NULL LIMIT 1",
    )[0]?.thread ?? "chat-1",
  );

it(
  "the weekly schedule runs eval-review and hears its result",
  SLOW,
  async () => {
    const kept: Finish = { outcome: "kept" };
    const answers: string[] = [];
    const told: string[] = [];
    const h: ShapeStack = await shapeStack({
      steps: {
        pick: { outcome: "picked", outputs: { targets: ["builder"] } },
        error_analysis: { outcome: "labelled" },
        findings: kept,
        cases: { outcome: "written" },
        propose: { outcome: "proposed" },
        confirm: { outcome: "checked", outputs: { report: "All stored." } },
      },
      other: async ({ agent, prompt, tool }) => {
        if (prompt.includes(ENDED)) {
          told.push(prompt);
          return "The weekly review is done.";
        }
        if (agent !== "eval-lead") return "Nothing to do.";
        if (!prompt.includes("Start the shape eval-review")) return "Noted.";
        const answer = await tool("workflow", {
          action: "start",
          shape: "eval-review",
          parameters: { target: "the dev team" },
          budget_usd: 8,
        });
        answers.push(answer);
        const id = /Opened the task `(t_\w+)`/.exec(answer)?.[1];
        if (id) h.follow(id);
        return "It has started.";
      },
    });

    const now = Date.now();
    h.fireSchedules(new Date(now));
    h.fireSchedules(new Date(now + 15 * 86_400_000));
    await h.drive({ done: () => told.length > 0 });

    expect(answers).toHaveLength(1);
    expect(answers[0]).toContain("told in this conversation when it ends");
    h.whole({
      result: "success",
      steps: [
        "pick picked",
        "error_analysis labelled",
        "findings kept",
        "cases written",
        "propose proposed",
        "confirm checked",
      ],
      report: ["> All stored."],
    });
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("completed:");
    const [task] = opened(h);
    expect(task).toMatchObject({
      agent: "eval-lead",
      requestedBy: "human",
      budgetUsd: 10,
      state: "completed",
    });
    expect(task?.input).toContain("> Start the shape eval-review");
  },
);

it(
  "a person asks ops, whose turn fails after the start and runs again",
  SLOW,
  async () => {
    const answers: string[] = [];
    const told: string[] = [];
    const h: ShapeStack = await shapeStack({
      steps: health,
      other: async ({ prompt, tool }) => {
        if (prompt.includes(ENDED)) {
          told.push(prompt);
          return "Healthy again.";
        }
        const answer = await tool("workflow", startHealth());
        answers.push(answer);
        const id = /Opened the task `(t_\w+)`/.exec(answer)?.[1];
        if (id) h.follow(id);
        if (answers.length === 1) throw new Error("the turn is cut");
        return "It has started.";
      },
    });

    write(h, "human", "ops", "A task is stuck, run server-health.");
    await h.drive({ done: () => told.length > 0 && answers.length > 1 });

    expect(answers[1]).toContain("this message already opened the task");
    expect(opened(h)).toHaveLength(1);
    expect(h.runs()).toHaveLength(1);
    expect(h.run()?.status).toBe("ended");
    expect(told).toHaveLength(1);
  },
);

it(
  "refuses an agent, an outside caller and a bad start; opens no task",
  SLOW,
  async () => {
    const answers: string[] = [];
    const h = await shapeStack({
      steps: {},
      other: async ({ prompt, tool }) => {
        const answer = await tool(
          "workflow",
          startHealth(prompt.includes("BAD") ? -1 : 5),
        );
        answers.push(answer);
        return "Not started.";
      },
    });

    write(h, "lead", "ops", "From an agent.");
    await h.drive({ done: () => answers.length === 1 });
    write(h, "external:term", "ops", "From outside.");
    await h.drive({ done: () => answers.length === 2 });
    write(h, "human", "ops", "BAD budget.");
    await h.drive({ done: () => answers.length === 3 });

    expect(answers[0]).toContain("this one answers `lead`");
    expect(answers[1]).toContain("this one answers `external:term`");
    expect(answers[2]).toContain("budget");
    expect(h.tasks()).toEqual([]);
    expect(h.sql("SELECT id FROM workflow_runs")).toEqual([]);
  },
);

/** A graph with one step of `builder`. */
const oneStep = {
  name: "change",
  title: "Change",
  description: "One change.",
  when_to_use: "Always.",
  not_for: "Nothing.",
  start: "a",
  nodes: [step("a"), endStep("done")],
  edges: [edge("a", "done")],
  limits: { budget_usd: 3 },
};

/** A git repo with one commit. */
function repoAt(dir: string): string {
  mkdirSync(dir, { recursive: true });
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@localhost", ...args],
      { cwd: dir, stdio: "pipe" },
    );
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "other");
  return realpathSync(dir);
}

it(
  "a person names a repo to lead, and builder's step works in it",
  SLOW,
  async () => {
    const answers: string[] = [];
    const told: string[] = [];
    const folders: string[] = [];
    const h: ShapeStack = await shapeStack({
      steps: { a: { outcome: "done" } },
      other: async ({ prompt, tool }) => {
        if (prompt.includes(ENDED)) {
          told.push(prompt);
          return "Changed.";
        }
        // The first turn of the new task starts nothing more.
        if (answers.length > 0) return "Noted.";
        for (const workspace of folders) {
          answers.push(
            await tool("workflow", {
              action: "start",
              graph: oneStep,
              workspace,
            }),
          );
        }
        const id = /Opened the task `(t_\w+)`/.exec(answers.at(-1) ?? "")?.[1];
        if (id) h.follow(id);
        return "Ok.";
      },
    });
    const other = repoAt(join(h.root, "data", "other"));
    const plain = mkdtempSync(join(tmpdir(), "no-repo-"));
    const outside = mkdtempSync(join(tmpdir(), "not-allowed-"));
    onTestFinished(() => {
      rmSync(plain, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    });
    // Refused first, so that the last one shows they stored nothing.
    folders.push(plain, repoAt(outside), other);

    write(h, "human", "lead", "Change this in the other repo.");
    await h.drive({ done: () => told.length > 0 });

    expect(answers[0]).toContain("is not in a git repository");
    expect(answers[1]).toContain(
      "`lead` may not work in `" + realpathSync(outside) + "`",
    );
    expect(answers[1]).toContain("workspace_allowed/2");
    expect(answers[2]).toContain(`Its repo is \`${other}\``);
    expect(h.sql("SELECT agent, workspace FROM tasks ORDER BY rowid")).toEqual([
      { agent: "lead", workspace: other },
      { agent: "builder", workspace: other },
    ]);
    expect(h.runs()).toHaveLength(1);
  },
);

it("refuses another repo in a task, and takes its own", SLOW, async () => {
  const answers: string[] = [];
  const folders: string[] = [];
  const h: ShapeStack = await shapeStack({
    steps: { a: { outcome: "done" } },
    other: async ({ prompt, tool }) => {
      if (!prompt.includes("Work on it.")) return "Noted.";
      const nodes = [step("a", { agent: "$owner" }), endStep("done")];
      for (const workspace of folders) {
        answers.push(
          await tool("workflow", {
            action: "start",
            graph: { ...oneStep, nodes },
            workspace,
          }),
        );
      }
      return "Ok.";
    },
  });
  folders.push(repoAt(join(h.root, "data", "other")), h.root);
  const task = seedTask(h.store.tasks, {
    agent: "lead",
    requestedBy: "human",
    input: "Work on it.",
  }).id;
  h.follow(task);
  enqueue(h.store, {
    thread: `task:${task}`,
    from: "human",
    to: "lead",
    kind: "task",
    body: "Work on it.",
    hops: 0,
  });

  await h.drive({ done: () => answers.length === 2 });

  expect(answers[0]).toContain("the repo of a run is that of its task");
  expect(answers[0]).toContain("create_task");
  expect(answers[1]).toContain("Started the run");
  expect(h.runs()).toHaveLength(1);
});

// A drawn graph of 12 dollars: above the limit that a start needs approval
// over, which no default shape with a limit of its own reaches.
const dear = {
  ...oneStep,
  nodes: [step("a", { agent: "$owner" }), endStep("done")],
  limits: { budget_usd: 12 },
};

it.each([false, true])(
  "waits for an approval without a task, and starts when granted, tainted (repo: %s)",
  SLOW,
  async (named) => {
    const told: string[] = [];
    const answers: string[] = [];
    const repos: string[] = [];
    let granted = false;
    const h: ShapeStack = await shapeStack({
      steps: { a: { outcome: "done" } },
      other: async ({ prompt, tool }) => {
        if (prompt.includes(ENDED)) {
          told.push(prompt);
          return "Done.";
        }
        if (prompt.includes("web hook")) return "Noted.";
        // Once granted, first the same call for another repo.
        for (const workspace of granted ? repos : repos.slice(-1)) {
          const answer = await tool("workflow", {
            action: "start",
            graph: dear,
            ...(named && { workspace }),
          });
          answers.push(answer);
          const id = /Opened the task `(t_\w+)`/.exec(answer)?.[1];
          if (id) h.follow(id);
        }
        return "Ok.";
      },
    });
    const other = repoAt(join(h.root, "data", "other"));
    repos.push(...(named ? [repoAt(join(h.root, "data", "second"))] : []));
    repos.push(other);
    const pending = () =>
      h.sql<{ id: string; args_json: string }>(
        "SELECT id, args_json FROM approvals WHERE status = 'pending'",
      );

    write(h, "source:github", "ops", "web hook");
    write(h, "human", "ops", "Change it with 12 dollars.");
    await h.drive({ done: () => pending().length > 0 });
    expect(h.tasks()).toEqual([]);
    expect(h.sql("SELECT id FROM workflow_runs")).toEqual([]);
    expect(pending()[0]?.args_json.includes(other)).toBe(named);

    granted = true;
    await h.post(`/api/approvals/${pending()[0]?.id}`, { approve: true });
    await h.drive({ done: () => told.length > 0 });

    const [task] = opened(h);
    expect(task?.tainted).toBe(true);
    expect(task?.input).toContain("> Change it with 12 dollars.");
    expect(task?.workspace).toBe(named ? other : undefined);
    expect(opened(h)).toHaveLength(1);
    // The grant was for one repo: the call for the other one waits again.
    expect(pending()).toHaveLength(named ? 1 : 0);
  },
);
