// `read-step`: what one step returned, whole, for who may view the run, and for
// an agent on a step of it, of its own inputs.
import { RunNotFoundError } from "../../domain/errors/run-not-found.error.ts";
import { StepReadError } from "../../domain/errors/step-read.error.ts";
import { mayViewRun } from "../../domain/model/run-record.ts";
import { inParts, inputsText, stepText } from "../../domain/model/step-read.ts";
import type { ReadStepPort } from "../../ports/in/read-step.port.ts";
import type { OwnerTaskReader } from "../../ports/out/owner-task.reader.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { ReadStepQuery } from "./read-step.query.ts";

export class ReadStepUseCase implements ReadStepPort {
  constructor(
    private readonly runs: Pick<RunRepository, "get" | "attempts">,
    private readonly ownerTasks: OwnerTaskReader,
  ) {}

  execute({ runId, by, task, ask }: ReadStepQuery): readonly string[] {
    const run = this.runs.get(runId);
    if (!run) throw new RunNotFoundError(runId);
    const attempts = this.runs.attempts(runId);
    const requesters = this.ownerTasks.find(run.ownerTask)?.requesters ?? [];
    if (mayViewRun(by, task, run, requesters)) {
      const { node } = ask;
      if (node === undefined) throw new StepReadError("Give `node`.");
      return inParts(stepText(runId, run.state, attempts, { ...ask, node }));
    }
    const mine = attempts.find(
      (a) => a.state !== "ended" && a.by?.kind === "task" && a.by.id === task,
    );
    if (!mine) throw new RunNotFoundError(runId);
    return inParts(inputsText(run.state, mine, ask));
  }
}
