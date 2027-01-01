import { describe, expect, it } from "vitest";
import { RecordLabelCommand } from "../../../src/features/evals/commands/record-label/record-label.command.ts";
import { RecordLabelUseCase } from "../../../src/features/evals/commands/record-label/record-label.use-case.ts";
import { LabelError } from "../../../src/features/evals/domain/errors/label.error.ts";
import { splitOf } from "../../../src/features/evals/domain/model/judge.ts";
import { FakeRubrics } from "./fakes.ts";
import { AT, clock, FakeLabels } from "./label-fakes.ts";
import { SeqIds } from "./report-fakes.ts";

function setup() {
  const labels = new FakeLabels();
  const useCase = new RecordLabelUseCase(
    labels,
    new FakeRubrics(),
    { exists: (id: string) => id === "t_1" },
    new SeqIds(),
    clock,
  );
  const record = (taskId: string, rubric: string, verdict: string) =>
    useCase.execute(
      new RecordLabelCommand(taskId, rubric, verdict, "external:ann"),
    );
  return { record, labels };
}

const fieldOf = (run: () => void): string | null => {
  try {
    run();
  } catch (err) {
    if (err instanceof LabelError) return err.field;
    throw err;
  }
  return null;
};

describe("RecordLabelUseCase", () => {
  it("writes the label with its split and answers the split", () => {
    const { record, labels } = setup();
    expect(record("t_1", "clarity", "fail")).toEqual({
      split: splitOf("t_1"),
    });
    expect(labels.added.map((a) => a.label)).toEqual([
      {
        id: "u1",
        taskId: "t_1",
        rubric: "clarity",
        verdict: "fail",
        by: "external:ann",
        split: splitOf("t_1"),
        at: AT,
      },
    ]);
  });

  it("refuses the verdict first, then the rubric, then the task", () => {
    const { record, labels } = setup();
    expect(fieldOf(() => record("t_9", "nope", "unsure"))).toBe("verdict");
    expect(fieldOf(() => record("t_9", "nope", "pass"))).toBe("rubric");
    expect(fieldOf(() => record("t_9", "clarity", "pass"))).toBe("task_id");
    expect(labels.added).toEqual([]);
  });
});
