import { describe, expect, it } from "vitest";
import { LabellingRefusedError } from "../../../src/features/evals/domain/errors/labelling-refused.error.ts";
import type { TrajectoryStep } from "../../../src/features/evals/domain/model/judge.ts";
import type { LabelEvidence } from "../../../src/features/evals/domain/model/label.ts";
import type { LabelJob } from "../../../src/features/evals/domain/model/label-job.ts";
import { CheckLabelAnswerQuery } from "../../../src/features/evals/queries/check-label-answer/check-label-answer.query.ts";
import { CheckLabelAnswerUseCase } from "../../../src/features/evals/queries/check-label-answer/check-label-answer.use-case.ts";
import type { GetTaskLabelItemQuery } from "../../../src/features/evals/queries/get-task-label-item/get-task-label-item.query.ts";
import { ListTasksUnderUseCase } from "../../../src/features/evals/queries/list-tasks-under/list-tasks-under.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeUseCase } from "./fakes.ts";
import {
  aJob,
  anItem,
  FakeChains,
  FakeLabelJobs,
  FakeSubtasks,
} from "./label-fakes.ts";
import { FakeAgents } from "./report-fakes.ts";

const step: TrajectoryStep = { tool: "bash", args: "ls", decision: "allow" };

function setup(...jobs: LabelJob[]) {
  const item = new FakeUseCase<
    GetTaskLabelItemQuery,
    { item: ReturnType<typeof anItem>; labelTaskId: string }
  >(() => ({ item: anItem(), labelTaskId: "t_label" }));
  const child = aTask({ id: "t_child" });
  const judge = aTask({ id: "t_judge", agent: "eval-judge" });
  const labeller = aTask({ id: "t_other", agent: "eval-labeller" });
  const useCase = new CheckLabelAnswerUseCase(
    item,
    new FakeLabelJobs(jobs),
    new ListTasksUnderUseCase(
      new FakeSubtasks({ t_1: [child, judge, labeller] }),
      new FakeAgents([anAgentSpec()]),
    ),
    new FakeChains(aTask(), child, judge, labeller),
    { trajectory: () => [step] },
  );
  return (...evidence: LabelEvidence[]) =>
    useCase.execute(new CheckLabelAnswerQuery("t_label", evidence));
}

const at = (taskId: string, n = 0): LabelEvidence => ({
  kind: "step",
  taskId,
  step: n,
  quote: "ls",
});

describe("CheckLabelAnswerUseCase", () => {
  it("answers the live job and the rubric's current version", () => {
    const check = setup(aJob());
    expect(
      check({ kind: "result", quote: "done" }, at("t_1"), at("t_child")),
    ).toEqual({ job: aJob(), currentSha: "abc" });
  });

  it("answers no job for a trial", () => {
    expect(setup()()).toEqual({ job: null, currentSha: "abc" });
  });

  it("refuses an item already answered", () => {
    const check = setup(aJob({ state: "labelled" }));
    expect(() => check()).toThrow(LabellingRefusedError);
    expect(() => check()).toThrow("this item was already answered");
  });

  it("refuses a quote the result does not hold", () => {
    expect(() => setup(aJob())({ kind: "result", quote: "nope" })).toThrow(
      'the item\'s result does not hold the quote "nope"',
    );
  });

  it("refuses a step the task does not have", () => {
    expect(() => setup(aJob())(at("t_1", 1))).toThrow("task t_1 has no step 1");
  });

  it("refuses a task that is not under the item, also a judge's or labeller's", () => {
    const check = setup(aJob());
    for (const id of ["t_zz", "t_judge", "t_other"]) {
      expect(() => check(at(id))).toThrow(
        `task ${id} is not the item's task or one under it`,
      );
    }
  });
});
