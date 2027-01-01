import { describe, expect, it } from "vitest";
import { SubmitLabelCommand } from "../../../src/features/evals/commands/submit-label/submit-label.command.ts";
import { SubmitLabelUseCase } from "../../../src/features/evals/commands/submit-label/submit-label.use-case.ts";
import { LabellingRefusedError } from "../../../src/features/evals/domain/errors/labelling-refused.error.ts";
import { splitOf } from "../../../src/features/evals/domain/model/judge.ts";
import type { LabelEvidence } from "../../../src/features/evals/domain/model/label.ts";
import type { LabelJob } from "../../../src/features/evals/domain/model/label-job.ts";
import type { CheckLabelAnswerQuery } from "../../../src/features/evals/queries/check-label-answer/check-label-answer.query.ts";
import { FakeUseCase } from "./fakes.ts";
import {
  AT,
  aJob,
  aLabel,
  clock,
  FakeLabelJobs,
  FakeLabels,
} from "./label-fakes.ts";
import { SeqIds, TrackedUnitOfWork } from "./report-fakes.ts";

const evidence: LabelEvidence[] = [{ kind: "result", quote: "done" }];

type Options = {
  job?: LabelJob | null;
  currentSha?: string;
  rows?: ReturnType<typeof aLabel>[];
  refused?: boolean;
};

function setup(options: Options = {}) {
  const job = options.job === undefined ? aJob() : options.job;
  const unitOfWork = new TrackedUnitOfWork();
  const labels = new FakeLabels(options.rows, unitOfWork);
  const jobs = new FakeLabelJobs(job ? [job] : [], unitOfWork);
  const check = new FakeUseCase<
    CheckLabelAnswerQuery,
    { job: LabelJob | null; currentSha: string }
  >(() => {
    if (options.refused) {
      throw new LabellingRefusedError("this item was already answered");
    }
    return { job, currentSha: options.currentSha ?? "abc" };
  });
  const useCase = new SubmitLabelUseCase(
    check,
    labels,
    jobs,
    new SeqIds(),
    unitOfWork,
    clock,
  );
  const submit = (
    verdict: "pass" | "fail" | "unsure" = "pass",
    model: string | null = "m1",
  ) =>
    useCase.execute(
      new SubmitLabelCommand("t_label", verdict, "because", evidence, model),
    );
  return { submit, labels, jobs, unitOfWork, check };
}

describe("SubmitLabelUseCase", () => {
  it("writes the label and ends the job in one unit of work", () => {
    const s = setup();
    expect(s.submit()).toEqual({ recorded: true });
    expect(s.check.asked[0]).toMatchObject({
      labelTaskId: "t_label",
      evidence,
    });
    expect(s.labels.added).toEqual([
      {
        inside: true,
        label: {
          id: "u1",
          taskId: "t_1",
          rubric: "clarity",
          verdict: "pass",
          by: "eval-labeller",
          split: splitOf("t_1"),
          at: AT,
          rubricSha: "abc",
          model: "m1",
        },
      },
    ]);
    expect(s.jobs.updated).toEqual([
      {
        id: "j_1",
        inside: true,
        patch: {
          state: "labelled",
          verdict: "pass",
          rationale: "because",
          evidence,
          model: "m1",
          endedAt: AT,
        },
      },
    ]);
    expect(s.unitOfWork.runs).toBe(1);
  });

  it("leaves the model out of a label when the agent names none", () => {
    const s = setup();
    s.submit("fail", null);
    expect(s.labels.added[0]?.label).not.toHaveProperty("model");
    expect(s.jobs.updated[0]?.patch.model).toBeNull();
  });

  it("writes no label for an unsure answer", () => {
    const s = setup();
    expect(s.submit("unsure")).toEqual({ recorded: true });
    expect(s.labels.added).toEqual([]);
    expect(s.jobs.updated[0]?.patch).toMatchObject({
      state: "unsure",
      verdict: "unsure",
    });
  });

  it("never replaces a label of the current version with an older answer", () => {
    const s = setup({
      currentSha: "new",
      rows: [aLabel({ by: "eval-labeller", rubricSha: "new" })],
    });
    s.submit();
    expect(s.labels.added).toEqual([]);
    expect(s.jobs.updated[0]?.patch.state).toBe("labelled");
  });

  it("writes an older answer when no label of the current version exists", () => {
    const s = setup({ currentSha: "new" });
    s.submit();
    expect(s.labels.added[0]?.label.rubricSha).toBe("abc");
  });

  it("records nothing for a trial", () => {
    const s = setup({ job: null });
    expect(s.submit()).toEqual({ recorded: false });
    expect(s.labels.added).toEqual([]);
    expect(s.jobs.updated).toEqual([]);
  });

  it("writes nothing when the answer is refused", () => {
    const s = setup({ refused: true });
    expect(() => s.submit()).toThrow(LabellingRefusedError);
    expect(s.labels.added).toEqual([]);
    expect(s.jobs.updated).toEqual([]);
  });
});
