import { describe, expect, it } from "vitest";
import { StartInvestigationCommand } from "../../../src/features/evals/commands/start-investigation/start-investigation.command.ts";
import { StartInvestigationUseCase } from "../../../src/features/evals/commands/start-investigation/start-investigation.use-case.ts";
import { NoInvestigatorError } from "../../../src/features/evals/domain/errors/no-investigator.error.ts";
import { investigationInput } from "../../../src/features/evals/domain/model/investigation.ts";
import { aMessage } from "../fakes/a-message.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import {
  aReport,
  FakeAgents,
  FakeTaskChanges,
  SeqIds,
  TrackedUnitOfWork,
} from "./report-fakes.ts";

function setup(maxBudgetUsd?: number, hasLead = true) {
  const unitOfWork = new TrackedUnitOfWork();
  const message = aMessage();
  const changes = new FakeTaskChanges(unitOfWork, [message]);
  const useCase = new StartInvestigationUseCase(
    new FakeAgents(
      hasLead
        ? [
            anAgentSpec({
              id: "eval-lead",
              ...(maxBudgetUsd !== undefined && { maxBudgetUsd }),
            }),
          ]
        : [],
    ),
    changes,
    new SeqIds(),
  );
  const start = () =>
    unitOfWork.run(() =>
      useCase.execute(new StartInvestigationCommand(aReport())),
    );
  return { start, changes, message };
}

describe("StartInvestigationUseCase", () => {
  it("makes the eval-lead task in the caller's transaction and returns what to announce", () => {
    const { start, changes, message } = setup();
    expect(start()).toEqual({ taskId: "t_1", queued: [message] });
    expect(changes.applied).toEqual([
      {
        inside: true,
        changes: [
          {
            op: "create",
            id: "t_1",
            agent: "eval-lead",
            input: investigationInput(aReport()),
            requestedBy: "human",
            budgetUsd: 3,
          },
        ],
      },
    ]);
  });

  it("keeps the budget under the investigator's lower cap", () => {
    const { start, changes } = setup(1);
    start();
    expect(changes.applied[0]?.changes[0]).toMatchObject({ budgetUsd: 1 });
  });

  it("refuses when eval-lead does not load", () => {
    const { start, changes } = setup(undefined, false);
    expect(start).toThrow(NoInvestigatorError);
    expect(changes.applied).toEqual([]);
  });
});
