import { describe, expect, it } from "vitest";
import type { AnnounceEndedThreadsPort } from "../../../src/core/message/ports/in/announce-ended-threads.port.ts";
import type { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskChangeResult } from "../../../src/core/task/domain/model/task-change.ts";
import { DispatchLabellingCommand } from "../../../src/features/evals/commands/dispatch-labelling/dispatch-labelling.command.ts";
import { DispatchLabellingUseCase } from "../../../src/features/evals/commands/dispatch-labelling/dispatch-labelling.use-case.ts";
import type { StartLabellingTaskCommand } from "../../../src/features/evals/commands/start-labelling-task/start-labelling-task.command.ts";
import { NoLabellerError } from "../../../src/features/evals/domain/errors/no-labeller.error.ts";
import type { LabelJob } from "../../../src/features/evals/domain/model/label-job.ts";
import type {
  LabellingItem,
  LabellingView,
} from "../../../src/features/evals/domain/model/labelling-item.ts";
import type { ListLabellingItemsQuery } from "../../../src/features/evals/queries/list-labelling-items/list-labelling-items.query.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeRubrics, FakeUseCase } from "./fakes.ts";
import {
  AT,
  aJob,
  aLabel,
  aLabellingItem,
  FakeChains,
  FakeLabelJobs,
  FakeLabels,
  NOW,
} from "./label-fakes.ts";
import {
  FakeAgents,
  FakeTaskChanges,
  TrackedUnitOfWork,
} from "./report-fakes.ts";

/** Applies a cancel to the tasks the use case reads. */
class CancellingChanges extends FakeTaskChanges {
  constructor(
    unitOfWork: TrackedUnitOfWork,
    private readonly chains: FakeChains,
  ) {
    super(unitOfWork);
  }

  override execute(command: ApplyTaskChangesCommand): TaskChangeResult {
    for (const change of command.changes) {
      if (change.op !== "cancel") continue;
      const task = this.chains.tasks.get(change.taskId);
      if (task) {
        this.chains.tasks.set(task.id, { ...task, state: "canceled" });
      }
    }
    return super.execute(command);
  }
}

type Options = {
  jobs?: LabelJob[];
  tasks?: Task[];
  items?: LabellingItem[];
  labels?: FakeLabels;
  noLabeller?: boolean;
};

function setup(options: Options = {}) {
  const unitOfWork = new TrackedUnitOfWork();
  const chains = new FakeChains(...(options.tasks ?? []));
  const jobs = new FakeLabelJobs(options.jobs ?? [], unitOfWork);
  const changes = new CancellingChanges(unitOfWork, chains);
  const announced = new FakeUseCase<
    Parameters<AnnounceEndedThreadsPort["execute"]>[0],
    void
  >(() => {});
  let made = 0;
  const start = new FakeUseCase<StartLabellingTaskCommand, { taskId: string }>(
    (command) => {
      if (options.noLabeller) throw new NoLabellerError(command.agent);
      made += 1;
      const taskId = `t_new${made}`;
      chains.tasks.set(
        taskId,
        aTask({ id: taskId, createdAt: AT, budgetUsd: command.taskUsd }),
      );
      if (command.job) {
        jobs.rows.push(
          aJob({
            id: `j_new${made}`,
            taskId: command.taskId,
            rubric: command.rubric,
            labelTaskId: taskId,
          }),
        );
      }
      return { taskId };
    },
  );
  const view: LabellingView = {
    settings: jobs.current,
    today: { spentUsd: 0, capUsd: 10 },
    counts: {
      queued: 0,
      working: 0,
      labelled: 0,
      needs_human: 0,
      failed: 0,
    },
    items: options.items ?? [],
  };
  const list = new FakeUseCase<ListLabellingItemsQuery, LabellingView>(
    () => view,
  );
  const useCase = new DispatchLabellingUseCase(
    jobs,
    options.labels ?? new FakeLabels(),
    new FakeRubrics(),
    chains,
    new FakeAgents([anAgentSpec({ id: "eval-labeller" })]),
    start,
    list,
    changes,
    announced,
    unitOfWork,
  );
  const tick = () => useCase.execute(new DispatchLabellingCommand(NOW));
  return { tick, jobs, start, list, changes, announced };
}

const ended = (over: Partial<Task> = {}): Task =>
  aTask({
    id: "t_label",
    agent: "eval-labeller",
    state: "failed",
    createdAt: AT,
    ...over,
  });

const item = (taskId: string, judgedAt = AT) =>
  aLabellingItem({ taskId, judgedAt });

const startedFor = (s: ReturnType<typeof setup>) =>
  s.start.asked.map((c) => c.taskId);

describe("DispatchLabellingUseCase", () => {
  it("retries a task that ended without an answer, also with the switch off", () => {
    const s = setup({ jobs: [aJob()], tasks: [ended()] });
    s.jobs.current = { ...s.jobs.current, enabled: false };
    s.tick();
    expect(s.start.asked).toEqual([
      expect.objectContaining({
        taskId: "t_1",
        rubric: "clarity",
        agent: "eval-labeller",
        caller: "evals:label",
        job: { rubricSha: "abc", attempt: 2, retries: "j_1" },
      }),
    ]);
  });

  it("waits for a running task", () => {
    const s = setup({ jobs: [aJob()], tasks: [ended({ state: "working" })] });
    s.tick();
    expect(s.start.asked).toEqual([]);
    expect(s.jobs.updated).toEqual([]);
  });

  it("cancels a task that asked a question, then handles it", () => {
    const s = setup({
      jobs: [aJob()],
      tasks: [ended({ state: "input-required" })],
    });
    s.tick();
    expect(s.changes.applied).toEqual([
      {
        inside: true,
        changes: [
          {
            op: "cancel",
            taskId: "t_label",
            by: "evals:label",
            reason: "the labelling task asked a question",
          },
        ],
      },
    ]);
    expect(s.announced.asked).toHaveLength(1);
    expect(startedFor(s)).toEqual(["t_1"]);
  });

  it("fails the job of an item a human labelled meanwhile", () => {
    const s = setup({
      jobs: [aJob()],
      tasks: [ended()],
      labels: new FakeLabels([aLabel()]),
    });
    s.tick();
    expect(s.jobs.updated[0]?.patch).toEqual({
      state: "failed",
      error: "a human labelled the item meanwhile",
      endedAt: AT,
    });
    expect(s.start.asked).toEqual([]);
  });

  it("fails the second attempt and a job of a changed rubric", () => {
    const second = setup({
      jobs: [aJob({ id: "j_0", state: "retried" }), aJob({ attempt: 2 })],
      tasks: [ended({ error: "out of budget" })],
    });
    second.tick();
    expect(second.jobs.updated[0]?.patch).toMatchObject({
      state: "failed",
      error: "out of budget",
    });
    const changed = setup({
      jobs: [aJob({ rubricSha: "old" })],
      tasks: [ended()],
    });
    changed.tick();
    expect(changed.jobs.updated[0]?.patch).toMatchObject({
      state: "failed",
      error: "the labelling task ended without a label",
    });
    expect([...second.start.asked, ...changed.start.asked]).toEqual([]);
  });

  it("starts the oldest judged items first, within maxRunning", () => {
    const s = setup({
      jobs: [aJob({ taskId: "t_busy" })],
      tasks: [ended({ state: "working" })],
      items: [
        item("t_new", "2026-03-02T00:00:00.000Z"),
        item("t_old", "2026-03-01T00:00:00.000Z"),
      ],
    });
    s.tick();
    expect(startedFor(s)).toEqual(["t_old"]);
    expect(s.start.asked[0]?.job).toEqual({ rubricSha: "abc", attempt: 1 });
    expect(s.list.asked[0]?.filter).toEqual({ limit: "all" });
  });

  it("stays within the daily cap, counting what runs", () => {
    const s = setup({ items: [item("t_a"), item("t_b"), item("t_c")] });
    s.jobs.current = { ...s.jobs.current, maxRunning: 5, dailyUsd: 1.5 };
    s.jobs.spentUsd = 0.5;
    s.tick();
    expect(s.start.asked).toHaveLength(2);
    expect(s.jobs.spendSince[0]).toBe("2026-03-02T00:00:00.000Z");
  });

  it("starts nothing new with the switch off", () => {
    const s = setup({ items: [item("t_a")] });
    s.jobs.current = { ...s.jobs.current, enabled: false };
    s.tick();
    expect(s.start.asked).toEqual([]);
  });

  it("skips an item with a working job", () => {
    const s = setup({
      jobs: [aJob({ rubricSha: "old" })],
      tasks: [ended({ state: "working" })],
      items: [item("t_1")],
    });
    s.tick();
    expect(s.start.asked).toEqual([]);
  });

  it("swallows a missing labeller on a retry but not on a new item", () => {
    const retry = setup({
      jobs: [aJob()],
      tasks: [ended()],
      noLabeller: true,
    });
    expect(retry.tick).not.toThrow();
    const fresh = setup({ items: [item("t_a")], noLabeller: true });
    expect(fresh.tick).toThrow(NoLabellerError);
  });
});
