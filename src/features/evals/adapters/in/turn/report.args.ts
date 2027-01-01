// The arguments of `report_behaviour`, which every way of filing a report reads:
// the turn's tool, the outside sessions' tool, the route and the command.

import {
  REPORT_KINDS,
  type ReportCall,
  type ReportKind,
} from "../../../domain/model/report.ts";

/** A non-empty string. */
export const isText = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

const isTexts = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(isText);

const isKind = (v: unknown): v is ReportKind =>
  (REPORT_KINDS as readonly unknown[]).includes(v);

export function parseReport(
  args: Record<string, unknown>,
): { action: ReportCall } | { error: string } {
  const { target, task_ids, kind, what, expected } = args;
  if (!isText(target) || !isText(what)) {
    return { error: "report_behaviour needs a non-empty 'target' and 'what'" };
  }
  if (!isKind(kind)) {
    return {
      error: `report_behaviour's 'kind' must be one of ${REPORT_KINDS.join(", ")}`,
    };
  }
  if (task_ids !== undefined && !isTexts(task_ids)) {
    return {
      error:
        "report_behaviour's 'task_ids' must be a list of non-empty task ids",
    };
  }
  if (expected !== undefined && !isText(expected)) {
    return {
      error: "report_behaviour's 'expected' must be a non-empty string",
    };
  }
  const tasks = [...new Set(task_ids ?? [])].map((t) => t.trim());
  return {
    action: {
      target: target.trim(),
      tasks,
      kind,
      what: what.trim(),
      ...(expected !== undefined && { expected: expected.trim() }),
    },
  };
}
