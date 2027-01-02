// `finish-node`: the outcome and the outputs of a step, checked at once so that
// its agent can correct them in the same turn, and stored on the attempt. It
// goes on running until its task ends; the last call counts.
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import {
  outcomeProblems,
  outputProblems,
} from "../../domain/model/run-outputs.ts";
import type {
  FinishNodeAnswer,
  FinishNodePort,
} from "../../ports/in/finish-node.port.ts";
import type { NodeTaskGateway } from "../../ports/out/node-task.gateway.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { FinishNodeCommand } from "./finish-node.command.ts";

const refused = (...problems: readonly string[]): FinishNodeAnswer => ({
  kind: "refused",
  problems,
});

export class FinishNodeUseCase implements FinishNodePort {
  constructor(
    private readonly runs: Pick<
      RunRepository,
      "attemptOfTask" | "get" | "changeAttempt"
    >,
    private readonly nodeTasks: Pick<NodeTaskGateway, "state">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: FinishNodeCommand): FinishNodeAnswer {
    return this.unitOfWork.run(() => this.store(command));
  }

  private store({ by, outcome, outputs }: FinishNodeCommand): FinishNodeAnswer {
    const attempt = this.runs.attemptOfTask(by.task);
    if (!attempt) return refused("This task is no step of a workflow run.");
    const task = this.nodeTasks.state(by.task);
    if (!task || task.agent !== by.agent) {
      return refused("This step is the task of another agent.");
    }
    const run = this.runs.get(attempt.runId);
    if (run?.status !== "open") return refused("The run of this step is over.");
    if (attempt.state !== "running" || Task.isFinal(task.state)) {
      return refused("This step is over, or its owner decides it now.");
    }
    const node = run.state.graph.nodes.find((n) => n.id === attempt.node);
    if (!node || node.kind === "end") return refused("There is no such step.");
    const problems = [
      ...outcomeProblems(node.outcomes, outcome),
      ...outputProblems(node, outputs),
    ];
    if (problems.length > 0) return refused(...problems);
    this.runs.changeAttempt({ ...attempt, outcome, outputs });
    return { kind: "stored" };
  }
}
