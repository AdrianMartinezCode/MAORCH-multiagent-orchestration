import { describe, expect, it } from "vitest";
import { ConcludeEvalRunCommand } from "../../../src/features/evals/commands/conclude-eval-run/conclude-eval-run.command.ts";
import { ConcludeEvalRunUseCase } from "../../../src/features/evals/commands/conclude-eval-run/conclude-eval-run.use-case.ts";
import { ConcludedRunNotFoundError } from "../../../src/features/evals/domain/errors/concluded-run-not-found.error.ts";
import { ProposalNotFoundError } from "../../../src/features/evals/domain/errors/proposal-not-found.error.ts";
import {
  approvedProposal,
  type ProposalOutcome,
} from "../../../src/features/evals/domain/model/proposal.ts";
import type { EvalRunRepository } from "../../../src/features/evals/ports/out/eval-run.repository.ts";
import type { ProposalRepository } from "../../../src/features/evals/ports/out/proposal.repository.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { anEvalRun, TrackedUnitOfWork } from "./report-fakes.ts";

function setup() {
  const conclusions: [string, string][] = [];
  const outcomes: [string, ProposalOutcome][] = [];
  const runs: Pick<EvalRunRepository, "get" | "setConclusions"> = {
    get: (id) => (id === "r1" ? anEvalRun(id) : null),
    setConclusions: (id, text) => {
      conclusions.push([id, text]);
    },
  };
  const proposal = approvedProposal(
    { target: "worker", change: "c", findings: ["f1"], evidenceRuns: ["r0"] },
    { id: "p1", taskId: "t_1" },
    "1970-01-01T00:00:00.000Z",
  );
  const proposals: Pick<ProposalRepository, "get" | "setOutcome"> = {
    get: (id) => (id === "p1" ? proposal : null),
    setOutcome: (id, outcome) => {
      outcomes.push([id, outcome]);
    },
  };
  const useCase = new ConcludeEvalRunUseCase(
    runs,
    proposals,
    new FakeClock(),
    new TrackedUnitOfWork(),
  );
  return { useCase, conclusions, outcomes };
}

describe("ConcludeEvalRunUseCase", () => {
  it("writes the run's conclusions", () => {
    const { useCase, conclusions, outcomes } = setup();
    const done = useCase.execute(new ConcludeEvalRunCommand("r1", "fine"));
    expect(done).toEqual({ runId: "r1" });
    expect(conclusions).toEqual([["r1", "fine"]]);
    expect(outcomes).toEqual([]);
  });

  it("records the proposal's outcome with this run as its after_run", () => {
    const { useCase, outcomes } = setup();
    const done = useCase.execute(
      new ConcludeEvalRunCommand("r1", "better", {
        id: "p1",
        outcome: "confirmed",
      }),
    );
    expect(done).toEqual({
      runId: "r1",
      proposalId: "p1",
      status: "confirmed",
    });
    expect(outcomes).toEqual([
      [
        "p1",
        {
          status: "confirmed",
          afterRun: "r1",
          outcome: "better",
          updatedAt: "1970-01-01T00:00:00.000Z",
        },
      ],
    ]);
  });

  it("refuses a missing run first, then a missing proposal, writing nothing", () => {
    const { useCase, conclusions, outcomes } = setup();
    const conclude = (runId: string) => () =>
      useCase.execute(
        new ConcludeEvalRunCommand(runId, "x", {
          id: "p_no",
          outcome: "refuted",
        }),
      );
    expect(conclude("r_no")).toThrow(ConcludedRunNotFoundError);
    expect(conclude("r1")).toThrow(ProposalNotFoundError);
    expect(conclusions).toEqual([]);
    expect(outcomes).toEqual([]);
  });
});
