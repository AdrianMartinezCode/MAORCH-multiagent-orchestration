import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { LabelItemCommand } from "../../../src/features/evals/commands/label-item/label-item.command.ts";
import { LabelItemUseCase } from "../../../src/features/evals/commands/label-item/label-item.use-case.ts";
import type { StartLabellingTaskCommand } from "../../../src/features/evals/commands/start-labelling-task/start-labelling-task.command.ts";
import { EvalItemRefusedError } from "../../../src/features/evals/domain/errors/eval-item-refused.error.ts";
import { LabellingRefusedError } from "../../../src/features/evals/domain/errors/labelling-refused.error.ts";
import type { LabelJob } from "../../../src/features/evals/domain/model/label-job.ts";
import type {
  LabellingItem,
  LabellingView,
} from "../../../src/features/evals/domain/model/labelling-item.ts";
import type { GetEvalItemQuery } from "../../../src/features/evals/queries/get-eval-item/get-eval-item.query.ts";
import type { ListLabellingItemsQuery } from "../../../src/features/evals/queries/list-labelling-items/list-labelling-items.query.ts";
import { IsHeldOutUseCase } from "../../../src/features/evals/queries/is-held-out/is-held-out.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeUseCase } from "./fakes.ts";
import {
  aHeldOutTask,
  aJob,
  aLabellingItem,
  anItem,
  FakeChains,
  FakeLabelJobs,
  holdoutRuns,
} from "./label-fakes.ts";
import { FakeAgents } from "./report-fakes.ts";

type Options = {
  items?: LabellingItem[];
  jobs?: LabelJob[];
  judged?: Task;
  unknown?: boolean;
};

function setup(options: Options = {}) {
  const getItem = new FakeUseCase<GetEvalItemQuery, ReturnType<typeof anItem>>(
    () => {
      if (options.unknown) throw new EvalItemRefusedError("no task t_1");
      return anItem();
    },
  );
  const list = new FakeUseCase<ListLabellingItemsQuery, LabellingView>(() => ({
    settings: jobs.current,
    today: { spentUsd: 0, capUsd: 0 },
    counts: {
      queued: 0,
      working: 0,
      labelled: 0,
      needs_human: 0,
      failed: 0,
    },
    items: options.items ?? [aLabellingItem()],
  }));
  const start = new FakeUseCase<StartLabellingTaskCommand, { taskId: string }>(
    () => ({ taskId: "t_made" }),
  );
  const jobs = new FakeLabelJobs(options.jobs);
  jobs.current = { enabled: false, maxRunning: 0, dailyUsd: 0, taskUsd: 0.5 };
  const useCase = new LabelItemUseCase(
    new FakeAgents([anAgentSpec({ id: "worker" })]),
    getItem,
    new IsHeldOutUseCase(
      new FakeChains(options.judged ?? aTask()),
      holdoutRuns(),
    ),
    jobs,
    list,
    start,
  );
  const label = (ref = "t_1:clarity", trial?: boolean, agent?: string) =>
    useCase.execute(new LabelItemCommand(ref, trial, agent));
  return { label, start, list };
}

describe("LabelItemUseCase", () => {
  it("starts the task and job of the item, whatever the switch and cap say", () => {
    const s = setup({
      jobs: [aJob({ state: "failed", attempt: 2 })],
    });
    expect(s.label()).toEqual({ taskId: "t_made" });
    expect(s.start.asked).toEqual([
      expect.objectContaining({
        taskId: "t_1",
        rubric: "clarity",
        agent: "eval-labeller",
        caller: "evals:label",
        taskUsd: 0.5,
        job: { rubricSha: "abc", attempt: 3 },
      }),
    ]);
    expect(s.list.asked[0]?.filter).toEqual({
      rubric: "clarity",
      limit: "all",
    });
  });

  it("refuses an agent that is no labeller, before reading the ref", () => {
    const s = setup();
    expect(() => s.label("bad", false, "worker")).toThrow(
      "agent worker is no labeller",
    );
    expect(() => s.label("bad", false, "worker")).toThrow(
      LabellingRefusedError,
    );
  });

  it("refuses a bad ref", () => {
    expect(() => setup().label("t_1")).toThrow(
      'item must be "<task_id>:<rubric>", got "t_1"',
    );
  });

  it("passes on why the item cannot be read", () => {
    expect(() => setup({ unknown: true }).label()).toThrow(
      EvalItemRefusedError,
    );
  });

  it("refuses a held-out task, also for a trial", () => {
    const s = setup({ judged: aHeldOutTask("t_1") });
    expect(() => s.label("t_1:clarity", true)).toThrow(
      "task t_1 belongs to a held-out run: not labelled",
    );
    expect(s.start.asked).toEqual([]);
  });

  it("makes a trial with no job", () => {
    const s = setup({ items: [] });
    expect(s.label("t_1:clarity", true)).toEqual({ taskId: "t_made" });
    expect(s.start.asked[0]?.caller).toBe("evals:label-trial");
    expect(s.start.asked[0]?.job).toBeUndefined();
  });

  it("refuses an item not judged, one a human labelled and one being labelled", () => {
    expect(() => setup({ items: [] }).label()).toThrow(
      "t_1:clarity is not a judged item",
    );
    const human = aLabellingItem({
      state: "labelled",
      label: {
        verdict: "pass",
        by: "human",
        at: "2026-03-01T00:00:00.000Z",
        rubricSha: null,
        model: null,
      },
    });
    expect(() => setup({ items: [human] }).label()).toThrow(
      "t_1:clarity has a human label",
    );
    expect(() => setup({ jobs: [aJob()] }).label()).toThrow(
      "t_1:clarity is already being labelled",
    );
  });
});
