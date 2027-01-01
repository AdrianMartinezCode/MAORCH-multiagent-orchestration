import { describe, expect, it } from "vitest";
import { RecordFindingCommand } from "../../../src/features/evals/commands/record-finding/record-finding.command.ts";
import { RecordFindingUseCase } from "../../../src/features/evals/commands/record-finding/record-finding.use-case.ts";
import { UnknownEvidenceTaskError } from "../../../src/features/evals/domain/errors/unknown-evidence-task.error.ts";
import type { Finding } from "../../../src/features/evals/domain/model/finding.ts";
import type { FindingRepository } from "../../../src/features/evals/ports/out/finding.repository.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeEvalTasks, SeqIds } from "./report-fakes.ts";

function setup() {
  const added: Finding[] = [];
  const findings: Pick<FindingRepository, "add"> = {
    add: (f) => {
      added.push(f);
    },
  };
  const useCase = new RecordFindingUseCase(
    new FakeEvalTasks({ t_ok: "human" }),
    findings,
    new SeqIds(),
    new FakeClock(),
  );
  return { useCase, added };
}

describe("RecordFindingUseCase", () => {
  it("writes the finding with who recorded it and answers its id", () => {
    const { useCase, added } = setup();
    const made = useCase.execute(
      new RecordFindingCommand("eval-lead", "t_ok", "worker", "loop"),
    );
    expect(made).toEqual({ id: "u1" });
    expect(added).toEqual([
      {
        id: "u1",
        taskId: "t_ok",
        target: "worker",
        label: "loop",
        note: null,
        by: "eval-lead",
        at: "1970-01-01T00:00:00.000Z",
      },
    ]);
  });

  it("refuses a task that does not exist and writes nothing", () => {
    const { useCase, added } = setup();
    expect(() =>
      useCase.execute(
        new RecordFindingCommand("eval-lead", "t_no", "worker", "loop", "n"),
      ),
    ).toThrow(UnknownEvidenceTaskError);
    expect(added).toEqual([]);
  });
});
