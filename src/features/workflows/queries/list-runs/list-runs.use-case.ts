// `list-runs`: the runs the asker may see, newest first.
import { UnreadableRunError } from "../../domain/errors/unreadable-run.error.ts";
import {
  mayViewRun,
  type RunEntry,
  type RunList,
  runEntry,
} from "../../domain/model/run-record.ts";
import type { RunSummary } from "../../domain/model/stored-run.ts";
import type { ListRunsPort } from "../../ports/in/list-runs.port.ts";
import type { OwnerTaskReader } from "../../ports/out/owner-task.reader.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { RunContextReader } from "../../ports/out/run-context.reader.ts";
import type { ListRunsQuery } from "./list-runs.query.ts";

export class ListRunsUseCase implements ListRunsPort {
  constructor(
    private readonly runs: Pick<RunRepository, "get" | "list" | "attempts">,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly context: RunContextReader,
  ) {}

  execute({ by, of, limit, task }: ListRunsQuery): RunList {
    const owners = new Map<string, ReturnType<OwnerTaskReader["find"]>>();
    const ownerOf = (id: string) => {
      if (!owners.has(id)) owners.set(id, this.ownerTasks.find(id));
      return owners.get(id);
    };
    let inScope: (run: RunSummary) => boolean = () => true;
    if (of !== "all" && "tree" in of) {
      const top = ownerOf(of.tree)?.topTask;
      inScope = (run) =>
        top !== undefined && ownerOf(run.ownerTask)?.topTask === top;
    }
    const filter = of !== "all" && "task" in of ? { ownerTask: of.task } : {};
    const found = this.runs
      .list(filter)
      .filter(
        (run) =>
          inScope(run) &&
          mayViewRun(by, task, run, ownerOf(run.ownerTask)?.requesters ?? []),
      );
    const most = Math.max(0, Math.trunc(limit));
    return {
      runs: found.slice(0, most).map((run) => this.entry(run)),
      more: Math.max(0, found.length - most),
    };
  }

  private entry(summary: RunSummary): RunEntry {
    try {
      const run = this.runs.get(summary.id);
      return runEntry(summary, run?.state, this.runs, this.context);
    } catch (e) {
      if (!(e instanceof UnreadableRunError)) throw e;
      return {
        ...runEntry(summary, undefined, this.runs, this.context),
        unreadable: e.message,
      };
    }
  }
}
