// The evals team's findings and conclusions in a turn (ADR 0162 §6, E4):
// `record_finding`, `list_findings` and `conclude_run`.

import type { FeatureAction } from "../../../../../core/gate/domain/model/action.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import type { FeatureTool } from "../../../../types.ts";
import { ConcludeEvalRunCommand } from "../../../commands/conclude-eval-run/conclude-eval-run.command.ts";
import { RecordFindingCommand } from "../../../commands/record-finding/record-finding.command.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import { runsEvals } from "../../../domain/model/eval-role.ts";
import { DEFAULT_FINDINGS_LIMIT } from "../../../domain/model/finding.ts";
import { parseSince } from "../../../domain/model/since.ts";
import { ListFindingsQuery } from "../../../queries/list-findings/list-findings.query.ts";
import { isText } from "./report.args.ts";

type RecordFinding = {
  kind: "record_finding";
  taskId: string;
  target: string;
  label: string;
  note?: string;
};
type ListFindings = {
  kind: "eval_read";
  op: "findings";
  target?: string;
  label?: string;
  /** An ISO date or `<n>d`, as called. */
  since?: string;
  limit?: number;
};
type ConcludeRun = {
  kind: "conclude_run";
  runId: string;
  conclusions: string;
  proposalId?: string;
  outcome?: "confirmed" | "refuted";
};

const recordOf = (a: FeatureAction) => a as unknown as RecordFinding;
const listOf = (a: FeatureAction) => a as unknown as ListFindings;
const concludeOf = (a: FeatureAction) => a as unknown as ConcludeRun;
const asFeature = (a: RecordFinding | ListFindings | ConcludeRun) =>
  a as unknown as FeatureAction;

const offered = (spec: Parameters<typeof runsEvals>[0]) =>
  runsEvals(spec) !== null;

/** A refusal as the model reads it; any other error goes through. */
function answered(work: () => string): string {
  try {
    return work();
  } catch (e) {
    if (e instanceof DomainError) return `error: ${e.message}`;
    throw e;
  }
}

export function parseRecordFinding(
  args: Record<string, unknown>,
): { action: RecordFinding } | { error: string } {
  const { task_id, target, label, note } = args;
  if (!isText(task_id) || !isText(target) || !isText(label)) {
    return {
      error: "record_finding needs a non-empty 'task_id', 'target' and 'label'",
    };
  }
  if (note !== undefined && !isText(note)) {
    return { error: "record_finding's 'note' must be a non-empty string" };
  }
  return {
    action: {
      kind: "record_finding",
      taskId: task_id.trim(),
      target: target.trim(),
      label: label.trim(),
      ...(note !== undefined && { note: note.trim() }),
    },
  };
}

export function parseListFindings(
  args: Record<string, unknown>,
): { action: ListFindings } | { error: string } {
  const { target, label, since, limit } = args;
  const wrong = (name: string) => ({
    error: `list_findings' '${name}' must be a non-empty string`,
  });
  if (target !== undefined && !isText(target)) return wrong("target");
  if (label !== undefined && !isText(label)) return wrong("label");
  if (since !== undefined && !isText(since)) return wrong("since");
  if (
    limit !== undefined &&
    (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1)
  ) {
    return { error: "list_findings' 'limit' must be a whole number from 1" };
  }
  return {
    action: {
      kind: "eval_read",
      op: "findings",
      ...(target !== undefined && { target: target.trim() }),
      ...(label !== undefined && { label: label.trim() }),
      ...(since !== undefined && { since: since.trim() }),
      ...(limit !== undefined && { limit }),
    },
  };
}

export function parseConcludeRun(
  args: Record<string, unknown>,
): { action: ConcludeRun } | { error: string } {
  const { run_id, conclusions, proposal_id, outcome } = args;
  if (!isText(run_id) || !isText(conclusions)) {
    return {
      error: "conclude_run needs a non-empty 'run_id' and 'conclusions'",
    };
  }
  if (proposal_id !== undefined && !isText(proposal_id)) {
    return { error: "conclude_run's 'proposal_id' must be a non-empty string" };
  }
  if (
    outcome !== undefined &&
    outcome !== "confirmed" &&
    outcome !== "refuted"
  ) {
    return { error: "conclude_run's 'outcome' must be confirmed or refuted" };
  }
  if ((proposal_id === undefined) !== (outcome === undefined)) {
    return {
      error:
        "conclude_run needs 'proposal_id' and 'outcome' together, or neither",
    };
  }
  return {
    action: {
      kind: "conclude_run",
      runId: run_id.trim(),
      conclusions: conclusions.trim(),
      ...(proposal_id !== undefined && { proposalId: proposal_id.trim() }),
      ...(outcome !== undefined && { outcome }),
    },
  };
}

export const RECORD_FINDING: FeatureTool = {
  name: "record_finding",
  kind: "record_finding",
  description:
    "Label one failure you found in a task, for a target: a short label from the failure taxonomy and an optional note. Findings feed proposals and cases.",
  inputSchema: {
    type: "object",
    properties: {
      task_id: { type: "string", description: "The task the failure is in" },
      target: { type: "string", description: "An agent id or team:<id>" },
      label: {
        type: "string",
        description: "A label from the failure taxonomy",
      },
      note: {
        type: "string",
        description: "What went wrong, in a sentence or two",
      },
    },
    required: ["task_id", "target", "label"],
  },
  offered,
  toAction({ args }) {
    const made = parseRecordFinding(args);
    return "error" in made ? made : { action: asFeature(made.action) };
  },
  term: (action) => ["record_finding", recordOf(action).target],
  execute(action, ctx) {
    const { taskId, target, label, note } = recordOf(action);
    return answered(() => {
      const { id } = ctx.features.evals.findings.recordFinding.execute(
        new RecordFindingCommand(ctx.spec.id, taskId, target, label, note),
      );
      return `recorded finding ${id}`;
    });
  },
};

export const LIST_FINDINGS: FeatureTool = {
  name: "list_findings",
  kind: "eval_read",
  description: "Findings recorded so far, newest first.",
  inputSchema: {
    type: "object",
    properties: {
      target: { type: "string", description: "An agent id or team:<id>" },
      label: { type: "string" },
      since: {
        type: "string",
        description: "An ISO date or date-time, or a number of days like 7d",
      },
      limit: {
        type: "number",
        description: "At most this many; 20 by default",
      },
    },
  },
  offered,
  toAction({ args }) {
    const made = parseListFindings(args);
    return "error" in made ? made : { action: asFeature(made.action) };
  },
  term: (action) => ["eval_read", listOf(action).op],
  execute(action, ctx) {
    const { target, label, since: raw, limit } = listOf(action);
    let since: string | null;
    try {
      since = parseSince(raw, ctx.clock.now());
    } catch (e) {
      if (e instanceof ScorecardsError) return `error: ${e.message}`;
      throw e;
    }
    const findings = ctx.features.evals.findings.listFindings.execute(
      new ListFindingsQuery({
        ...(target !== undefined && { target }),
        ...(label !== undefined && { label }),
        ...(since !== null && { since }),
        limit: limit ?? DEFAULT_FINDINGS_LIMIT,
      }),
    );
    return JSON.stringify({ findings });
  },
};

export const CONCLUDE_RUN: FeatureTool = {
  name: "conclude_run",
  kind: "conclude_run",
  description:
    "Write what you concluded from a run. With proposal_id and outcome, also mark that proposal confirmed or refuted by this run.",
  inputSchema: {
    type: "object",
    properties: {
      run_id: { type: "string" },
      conclusions: {
        type: "string",
        description: "What the run shows, in a few sentences",
      },
      proposal_id: { type: "string" },
      outcome: { type: "string", enum: ["confirmed", "refuted"] },
    },
    required: ["run_id", "conclusions"],
  },
  offered,
  toAction({ args }) {
    const made = parseConcludeRun(args);
    return "error" in made ? made : { action: asFeature(made.action) };
  },
  term: (action) => ["conclude_run", concludeOf(action).runId],
  execute(action, ctx) {
    const { runId, conclusions, proposalId, outcome } = concludeOf(action);
    return answered(() =>
      JSON.stringify(
        ctx.features.evals.findings.concludeRun.execute(
          new ConcludeEvalRunCommand(
            runId,
            conclusions,
            proposalId !== undefined && outcome !== undefined
              ? { id: proposalId, outcome }
              : undefined,
          ),
        ),
      ),
    );
  },
};
