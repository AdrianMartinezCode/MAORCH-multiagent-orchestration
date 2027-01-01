import { describe, expect, it } from "vitest";
import { StartInvestigationCommand } from "../../../src/features/evals/commands/start-investigation/start-investigation.command.ts";
import { StartInvestigationUseCase } from "../../../src/features/evals/commands/start-investigation/start-investigation.use-case.ts";
import { NoInvestigatorError } from "../../../src/features/evals/domain/errors/no-investigator.error.ts";
import { investigationInput } from "../../../src/features/evals/domain/model/investigation.ts";
import { aMessage } from "../fakes/a-message.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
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
  const published: boolean[] = [];
  const events = new RecordingEvents(() => published.push(unitOfWork.inside));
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
    unitOfWork,
    events,
  );
  const start = () => useCase.execute(new StartInvestigationCommand(aReport()));
  return { start, changes, events, published, message };
}

describe("StartInvestigationUseCase", () => {
  it("makes the eval-lead task inside the unit of work and announces after it", () => {
    const { start, changes, events, published, message } = setup();
    expect(start()).toEqual({ taskId: "t_1" });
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
    expect(events.emitted).toEqual([{ type: "message_queued", message }]);
    expect(published).toEqual([false]);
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
