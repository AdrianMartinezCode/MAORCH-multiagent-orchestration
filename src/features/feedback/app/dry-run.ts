// The dry run of the reaction reader (ADR 0172): what it would rate in past
// transcripts, with the real reader, without writing anything. Pure: the
// transcripts and the database are read by the adapter that calls it.

import type { Task } from "../../../core/task/domain/model/task.ts";
import {
  type DryRunLine,
  type DryRunReport,
  type DryRunTranscript,
  dryRunLine,
  dryRunReport,
} from "../domain/model/dry-run-report.ts";
import { candidatesAmong } from "../domain/model/reaction-candidates.ts";
import type { ReactionReaderGateway } from "../ports/out/reaction-reader.gateway.ts";

export type {
  DryRunReport,
  DryRunTranscript,
} from "../domain/model/dry-run-report.ts";
/** For the command, which may not import a migrated port itself. */
export type { ReactionReaderGateway };

export type DryRunDeps = {
  taskOf(id: string): Task | null;
  reader: ReactionReaderGateway;
  model: string;
};

/**
 * Reads each message that has candidate tasks, one call after the other. A
 * message with no candidate makes no call, as on the live path.
 */
export async function dryRun(
  deps: DryRunDeps,
  transcripts: DryRunTranscript[],
): Promise<DryRunReport> {
  const lines: DryRunLine[] = [];
  for (const t of transcripts) {
    const tasks: Task[] = [];
    for (const id of new Set(t.tasks)) {
      const task = deps.taskOf(id);
      if (task) tasks.push(task);
    }
    for (const m of t.messages) {
      const candidates = candidatesAmong(tasks, m);
      if (candidates.length === 0) continue;
      const answer = await deps.reader.read({
        text: m.text,
        candidates,
        model: deps.model,
      });
      lines.push(dryRunLine(answer));
    }
  }
  return dryRunReport(lines);
}

const money = (v: number | null) => (v === null ? "$-" : `$${v.toFixed(4)}`);
const quoted = (v: string | null) => (v === null ? "-" : JSON.stringify(v));

/** One line per call, then the totals and the count of each rating. */
export function reportLines(r: DryRunReport): string[] {
  return [
    ...r.lines.map((l) =>
      [
        l.task ?? "-",
        l.rating,
        quoted(l.quote),
        quoted(l.lesson),
        money(l.costUsd),
      ].join("  "),
    ),
    `calls ${r.lines.length}  total ${money(r.totalCostUsd)}  mean ${money(r.meanCostUsd)}`,
    `ratings good ${r.ratings.good}  mixed ${r.ratings.mixed}  bad ${r.ratings.bad}  none ${r.ratings.none}  unread ${r.ratings.unread}`,
  ];
}
