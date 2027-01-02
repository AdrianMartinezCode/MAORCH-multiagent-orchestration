// A server restart waits while an eval run of this server is in progress.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { restart } from "../../../src/adapters/out/system/self-update.ts";
import { ListSubtasksUseCase } from "../../../src/core/task/queries/list-subtasks/list-subtasks.use-case.ts";
import { run } from "../../../src/main/run.ts";
import { workflowModule } from "../../../src/main/workflow.module.ts";
import { fsProject, projectDeps } from "../../support/agents.ts";
import { approvalApi, featuresApi, taskPorts } from "../../support/tasks.ts";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "restart-hold-"));
});
afterEach(() => {
  restart.clear();
  restart.holdWhile(null);
  rmSync(root, { recursive: true, force: true });
});

describe("server start", () => {
  it("holds a restart while an eval run of this server is running", async () => {
    const db = join(root, "agents.db");
    const agents = join(root, "agents");
    mkdirSync(join(agents, "planner"), { recursive: true });
    writeFileSync(
      join(agents, "planner", "agent.md"),
      "---\nmodel: default\ncan_message: []\n---\nYou are planner.\n",
    );
    const store = new SqliteDatabase(db);
    try {
      await run(
        {
          store,
          tasks: taskPorts(store),
          approvals: approvalApi({ store }),
          db,
          ...projectDeps(fsProject(agents)),
          features: featuresApi({ store, project: fsProject(agents) }),
          workflowViews: workflowModule({
            listSubtasks: new ListSubtasksUseCase(store.tasks),
            store,
            ...projectDeps(fsProject(agents)),
          }),
          out: () => {},
          repair: () => {},
        },
        { once: true },
      );
      store.evalRuns.create({
        id: "e_1",
        target: "planner",
        suite: "regression",
        kind: "regression",
        gitSha: "abc1234",
        dirty: false,
        trials: 1,
        status: "running",
        costUsd: 0,
        createdBy: "human",
        startedAt: "2026-12-19T10:00:00.000Z",
        endedAt: null,
        pid: process.pid,
        host: hostname(),
      });
      restart.request("x");
      expect(restart.heldBy).toBe("1 eval run(s) in progress");
      expect(restart.pending).toBeNull();
    } finally {
      store.close();
    }
  });
});
