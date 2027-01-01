// A plan change and its `plan.updated` task event are written in one
// `UnitOfWork.run`: both stay, or neither does. Over a real SqliteDatabase.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { CheckAgentExistsPort } from "../../../src/core/agent/ports/in/check-agent-exists.port.ts";
import type { RecordTaskEventPort } from "../../../src/core/task/ports/in/record-task-event.port.ts";
import { AnswerPlanCommand } from "../../../src/features/plans/commands/answer-plan/answer-plan.command.ts";
import { AnswerPlanUseCase } from "../../../src/features/plans/commands/answer-plan/answer-plan.use-case.ts";
import { MarkPlanStepCommand } from "../../../src/features/plans/commands/mark-plan-step/mark-plan-step.command.ts";
import { MarkPlanStepUseCase } from "../../../src/features/plans/commands/mark-plan-step/mark-plan-step.use-case.ts";
import { SetPlanCommand } from "../../../src/features/plans/commands/set-plan/set-plan.command.ts";
import { SetPlanUseCase } from "../../../src/features/plans/commands/set-plan/set-plan.use-case.ts";
import type { PlanDraft } from "../../../src/features/plans/domain/model/plan-draft.ts";
import { testClock } from "../../clock.ts";
import { seedTask } from "../../support/seed-task.ts";
import { settings, steps, world } from "./fakes.ts";

const AT = "2030-05-06T07:08:09.000Z";

const draft: PlanDraft = { size: "small", rationale: "r", risks: [], steps };

const agentExists: CheckAgentExistsPort = { execute: () => true };

const records: RecordTaskEventPort = { execute: () => {} };

const fails: RecordTaskEventPort = {
  execute: () => {
    throw new Error("event store down");
  },
};

let root: string;
let store: SqliteDatabase;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "plans-atomic-write-"));
  store = new SqliteDatabase(join(root, "agents.db"));
  seedTask(store.tasks, {
    id: "t_root",
    agent: "lead",
    requestedBy: "human",
    input: "do it",
  });
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

function setPlan(recordTaskEvent: RecordTaskEventPort) {
  const { findTaskChain, listSubtasks } = world();
  return new SetPlanUseCase(
    store.plans,
    findTaskChain,
    listSubtasks,
    recordTaskEvent,
    agentExists,
    new SqliteUnitOfWork(store),
    testClock(() => Date.parse(AT)),
  ).execute(new SetPlanCommand("t_root", "ship", settings, "lead", draft));
}

/** Stores v1 of the plan of `t_root`, pending approval, and returns it. */
function seedPlan() {
  setPlan(records);
  return store.plans.get("t_root");
}

describe("plan commands write the plan and its event together", () => {
  it("set-plan stores no plan when recording the event throws", () => {
    expect(() => setPlan(fails)).toThrow("event store down");
    expect(store.plans.get("t_root")).toBeNull();
  });

  it("answer-plan keeps the plan as it was when recording the event throws", () => {
    const before = seedPlan();
    const { findTaskChain, listSubtasks } = world();
    const answer = new AnswerPlanUseCase(
      store.plans,
      findTaskChain,
      listSubtasks,
      fails,
      new SqliteUnitOfWork(store),
    );
    expect(() =>
      answer.execute(
        new AnswerPlanCommand("t_root", settings, "human", "approved"),
      ),
    ).toThrow("event store down");
    expect(store.plans.get("t_root")).toEqual(before);
  });

  it("mark-plan-step keeps the plan as it was when recording the event throws", () => {
    const before = seedPlan();
    const { findTaskChain, listSubtasks } = world();
    const mark = new MarkPlanStepUseCase(
      store.plans,
      findTaskChain,
      listSubtasks,
      fails,
      new SqliteUnitOfWork(store),
    );
    expect(() =>
      mark.execute(
        new MarkPlanStepCommand("t_root", settings, "lead", "a", "done"),
      ),
    ).toThrow("event store down");
    expect(store.plans.get("t_root")).toEqual(before);
  });

  it("set-plan stamps the revision's createdAt with the clock's time", () => {
    const plan = seedPlan();
    expect(plan?.revisions[0]?.createdAt).toBe(AT);
  });
});
