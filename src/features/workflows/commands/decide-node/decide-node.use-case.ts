// `decide-node`: what the owner, or the human, decides on a held step, in the
// transaction and with the counter of `advance-run`. What follows starts with
// the next step of the engine.
import { type Decided, decideStep } from "../../domain/model/engine-decide.ts";
import { EngineDraft } from "../../domain/model/engine-plan.ts";
import { begin, collect } from "../../domain/model/engine-settle.ts";
import type { DecideNodePort } from "../../ports/in/decide-node.port.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { RunStepGateway } from "../../ports/out/run-step.gateway.ts";
import type { ShapeJsonGateway } from "../../ports/out/shape-json.gateway.ts";
import type { DecideNodeCommand } from "./decide-node.command.ts";

const refused = (problem: string): Decided => ({
  kind: "refused",
  problems: [problem],
});

export class DecideNodeUseCase implements DecideNodePort {
  constructor(
    private readonly steps: RunStepGateway,
    private readonly runs: Pick<RunRepository, "get">,
    private readonly json: Pick<ShapeJsonGateway, "write">,
  ) {}

  execute(command: DecideNodeCommand): Decided {
    const { by, runId, node, decision, options } = command;
    return this.steps.transact((announcements) => {
      const run = this.runs.get(runId);
      if (!run) return refused(`There is no run \`${runId}\`.`);
      if (
        by !== "human" &&
        (by.agent !== run.ownerAgent || by.task !== run.ownerTask)
      ) {
        return refused(
          `Only the owner of the run \`${runId}\`, from its task, or the human decides its steps.`,
        );
      }
      const view = this.steps.read(runId);
      if (!view) return refused(`The run \`${runId}\` is over.`);
      const draft = new EngineDraft(view, begin);
      // First what happened since the last tick: it may change what is held.
      collect(draft);
      const answer = decideStep(draft, node, decision, {
        who: by === "human" ? "the human" : "the owner",
        approved: options.approved === true,
        ...(options.item !== undefined && { item: options.item }),
      });
      if (!options.dryRun) {
        this.steps.write(view, draft.plan(), announcements);
      }
      // Whoever checks first shows the graph of the approval.
      return options.dryRun && answer.kind === "needs-approval"
        ? { ...answer, graph: this.json.write(draft.run.graph) }
        : answer;
    });
  }
}
