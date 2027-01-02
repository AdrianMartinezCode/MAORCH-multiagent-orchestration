// `get-run`: the whole record of one run.
import { RunNotFoundError } from "../../domain/errors/run-not-found.error.ts";
import { executionsUsed, maxExecutionsOf } from "../../domain/model/run.ts";
import {
  attemptRecord,
  endResults,
  loopCounts,
  mayViewRun,
  type RunRecord,
  runEntry,
} from "../../domain/model/run-record.ts";
import { runsBelow } from "../../domain/model/run-tree.ts";
import type { GetRunPort } from "../../ports/in/get-run.port.ts";
import type { OwnerTaskReader } from "../../ports/out/owner-task.reader.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { RunContextReader } from "../../ports/out/run-context.reader.ts";
import type { ShapeJsonGateway } from "../../ports/out/shape-json.gateway.ts";
import type { GetRunQuery } from "./get-run.query.ts";

export class GetRunUseCase implements GetRunPort {
  constructor(
    private readonly runs: Pick<
      RunRepository,
      "get" | "graphs" | "attempts" | "ofOwnerTask"
    >,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly context: RunContextReader,
    private readonly json: Pick<ShapeJsonGateway, "write">,
  ) {}

  execute({ runId, by, task }: GetRunQuery): RunRecord {
    const run = this.runs.get(runId);
    const requesters = run && this.ownerTasks.find(run.ownerTask)?.requesters;
    if (!run || !mayViewRun(by, task, run, requesters ?? [])) {
      throw new RunNotFoundError(runId);
    }
    const { state } = run;
    const attempts = this.runs.attempts(runId);
    const nested = runsBelow(this.runs.ofOwnerTask(run.ownerTask), runId).map(
      (summary) => {
        const { now: _, ...entry } = runEntry(
          summary,
          undefined,
          this.runs,
          this.context,
        );
        return entry;
      },
    );
    return {
      ...runEntry(run, state, this.runs, this.context),
      shape: run.shape,
      made: run.made,
      ...(run.madeFrom && { madeFrom: run.madeFrom }),
      ...(this.runs.graphs(runId)[0]?.by === "server" && {
        startedBy: "server" as const,
      }),
      parameters: state.parameters,
      revisions: this.runs.graphs(runId).map(({ runId: _, ...revision }) => ({
        ...revision,
        json: this.json.write(revision.graph),
      })),
      // A step that goes on costs what its work costs at this moment.
      attempts: attempts.map((a) => {
        const costUsd =
          a.state !== "ended" && a.by?.kind === "task"
            ? (this.context.costUsd(a.by.id) ?? a.costUsd)
            : a.costUsd;
        return attemptRecord({ ...a, costUsd });
      }),
      executions: state.executions,
      used: {
        executions: executionsUsed(state),
        most: maxExecutionsOf(state.graph),
      },
      loops: loopCounts(state),
      dropped: state.dropped,
      ...(state.stopped && { cutShort: state.stopped }),
      nested,
      ends: endResults(state),
    };
  }
}
