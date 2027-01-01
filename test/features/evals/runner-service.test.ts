// A trial over the real task service and the Prolog gate (ADR 0162 §4): its task
// as `evals:<run>`, its worktree, and a case's command through eval_check.

import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import { GitTrialWorkspaceGateway } from "../../../src/features/evals/adapters/out/git/git-trial-workspace.gateway.ts";
import { ShellCheckCommandGateway } from "../../../src/features/evals/adapters/out/process/shell-check-command.gateway.ts";
import { AwaitEvalTaskCommand } from "../../../src/features/evals/commands/await-eval-task/await-eval-task.command.ts";
import { AwaitEvalTaskUseCase } from "../../../src/features/evals/commands/await-eval-task/await-eval-task.use-case.ts";
import { RunTrialCommand } from "../../../src/features/evals/commands/run-trial/run-trial.command.ts";
import { RunTrialUseCase } from "../../../src/features/evals/commands/run-trial/run-trial.use-case.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import type { EvalCase } from "../../../src/features/evals/domain/model/case.ts";
import type { EvalResult } from "../../../src/features/evals/domain/model/eval-result.ts";
import { systemClock } from "../../clock.ts";
import { aCase } from "../../core/evals/fakes.ts";
import { gitRepo } from "../../git.ts";
import { hostPorts } from "../../ports.ts";
import { prolog } from "../../prolog.ts";
import { fsProject } from "../../support/agents.ts";
import { moveTask } from "../../support/seed-task.ts";
import { withTasks } from "../../support/tasks.ts";

let root: string;
let store: SqliteDatabase;
let agentsDir: string;
let worktreesDir: string;

function writeAgent(id: string, frontmatter: string) {
  const dir = join(agentsDir, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "agent.md"),
    `---\n${frontmatter}\n---\nYou are ${id}.\n`,
  );
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "eval-svc-")));
  agentsDir = join(root, "agents");
  worktreesDir = join(root, "data", "worktrees");
  // `coder` lists no caller: only an eval run may hand it a task here.
  writeAgent(
    "coder",
    "route: claude-code\nmodel: sonnet\nworkspace: repos/default\naccepts_tasks_from: []\nmax_budget_usd: 2",
  );
  writeAgent(
    "verifier",
    "route: claude-code\nmodel: sonnet\nworkspace: repos/default\nbash:\n  - ls\n  - pnpm test\naccepts_tasks_from: []",
  );
  gitRepo(join(root, "repos", "default"));
  gitRepo(join(root, "repos", "other"));
  gitRepo(join(root, "data", "evals", "workspaces", "e_1", "case-1"));
  store = new SqliteDatabase(join(root, "agents.db"));
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const deps = () =>
  withTasks({
    clock: systemClock,
    ids: systemIds,
    store,
    project: fsProject(agentsDir),
    workspace: hostPorts.workspace,
    ...prolog(agentsDir),
  });
const trial = () => join(root, "data", "evals", "workspaces", "e_1", "case-1");

const workspaces = () =>
  new GitTrialWorkspaceGateway(
    join(root, "data", "evals", "workspaces"),
    join(root, "evals", "fixtures"),
    worktreesDir,
  );

/**
 * One trial of `coder` through `run-trial`: the real task service and gate, the
 * shell in `folder`, and a task that is not waited for.
 */
async function runTrial(
  evalCase: EvalCase,
  { folder = trial(), leftUsd = 100 } = {},
) {
  const d = deps();
  const rows: EvalResult[] = [];
  const ids: string[] = [];
  const outputs: { exitCode: number | null; output: string }[] = [];
  const shell = new ShellCheckCommandGateway();
  const registry = new EvalRunRegistry();
  registry.add("e_1");
  await new RunTrialUseCase(
    { addResult: (r) => void rows.push(r) },
    { counts: (id, tree) => store.evalTasks.counts(id, tree) },
    {
      create: async () => ({ path: folder, baseSha: "HEAD" }),
      cleanup: async () => {},
      workdirOf: () => folder,
    },
    { changedFiles: async () => [] },
    {
      run: async (command, cwd) => {
        const out = await shell.run(command, cwd);
        outputs.push(out);
        return out;
      },
    },
    d.gate,
    d.tasks.createTask,
    d.tasks.cancelTask,
    {
      execute: async ({ taskId }) => {
        ids.push(taskId);
        return {
          state: "completed",
          result: "done",
          costUsd: 0,
          agent: "coder",
          thread: `task:${taskId}`,
        };
      },
    },
    {
      execute: async () => {
        throw new Error("no judge here");
      },
    },
    registry,
    systemClock,
    systemIds,
  ).execute(new RunTrialCommand("e_1", "coder", evalCase, 1, leftUsd));
  return { rows, taskId: ids[0] ?? "", outputs };
}

/** A task as a trial makes it, not yet started. */
const trialTask = async () => {
  const { taskId } = await runTrial(aCase({ target: "coder", checks: [] }));
  return taskId;
};

const awaitTask = (taskId: string, timeoutMs: number) => {
  const { tasks } = deps();
  return new AwaitEvalTaskUseCase(
    tasks.waitForTask,
    tasks.cancelTask,
    systemClock,
  ).execute(new AwaitEvalTaskCommand(taskId, "evals:e_1", timeoutMs));
};

describe("a trial's task", () => {
  it("creates the trial's task as the eval run, in its folder, with the case budget", async () => {
    const { taskId } = await runTrial(
      aCase({ target: "coder", budgetUsd: 0.5 }),
    );
    expect(store.tasks.get(taskId)).toMatchObject({
      agent: "coder",
      requestedBy: "evals:e_1",
      workspace: trial(),
      budgetUsd: 0.5,
      state: "submitted",
    });
  });

  it("caps the budget at the agent's own", async () => {
    const { taskId } = await runTrial(
      aCase({ target: "coder", budgetUsd: 50 }),
    );
    expect(store.tasks.get(taskId)?.budgetUsd).toBe(2);
  });

  it("returns the reason when the service refuses", async () => {
    const { rows } = await runTrial(aCase({ target: "coder" }), {
      folder: join(root, "repos", "other"),
    });
    expect(rows).toMatchObject([
      {
        grader: "runner:error",
        reason: expect.stringContaining("workspace_allowed"),
      },
    ]);
  });

  it("reads the task once final, and finds the worktree its agent made", async () => {
    const id = await trialTask();
    const workdir = () =>
      workspaces().workdirOf({ agent: "coder", thread: `task:${id}` });
    expect(workdir()).toBeNull();
    moveTask(store.tasks, id, "working");
    moveTask(store.tasks, id, "completed", { result: "all done" });
    store.tasks.addCost(id, 0.25);
    const snap = await awaitTask(id, 1000);
    expect(snap).toEqual({
      state: "completed",
      result: "all done",
      costUsd: 0.25,
      agent: "coder",
      thread: `task:${id}`,
    });
    const wt = join(worktreesDir, `coder@task@${id}`);
    execFileSync(
      "git",
      ["worktree", "add", wt, "-b", `agent/coder@task@${id}`],
      {
        cwd: trial(),
      },
    );
    expect(workdir()).toBe(wt);
  });

  it("returns a task that is not final when the time is up, and cancels it", async () => {
    const id = await trialTask();
    const snap = await awaitTask(id, 10);
    expect(snap.state).toBe("submitted");
    expect(store.tasks.get(id)?.state).toBe("canceled");
  });
});

describe("a case's command", () => {
  const command = (run: string, folder: string) =>
    runTrial(
      aCase({
        target: "coder",
        checks: [{ dim: "cmd", kind: "run", run }],
      }),
      { folder },
    );

  it("runs an allowed command in the folder and reports its exit code", async () => {
    // Inside a trial folder, where the task may be made.
    const work = join(trial(), "work");
    mkdirSync(work);
    writeFileSync(join(work, "marker.txt"), "x");
    const { rows, outputs } = await command("ls", work);
    expect(outputs).toMatchObject([{ exitCode: 0 }]);
    expect(outputs[0]?.output).toContain("marker.txt");
    expect(rows[0]).toMatchObject({ dimension: "cmd", verdict: "pass" });
  });

  it("is not run when the gate denies it, with the rule's name", async () => {
    const { rows, outputs } = await command("rm -rf x", trial());
    expect(outputs).toEqual([]);
    expect(rows[0]).toMatchObject({
      dimension: "cmd",
      verdict: "fail",
      reason: "not allowed: denied by eval_check",
    });
  });

  it("reports a failing command's exit code", async () => {
    const { rows, outputs } = await command("ls nope-missing", trial());
    expect(outputs).toHaveLength(1);
    expect(outputs[0]?.exitCode).not.toBe(0);
    expect(rows[0]).toMatchObject({ dimension: "cmd", verdict: "fail" });
  });
});
