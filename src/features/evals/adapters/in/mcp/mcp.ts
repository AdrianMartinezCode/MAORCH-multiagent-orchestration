// The eval tools an outside Claude session has on /mcp/external and through the
// stdio bridge (ADR 0162 §6), each with a twin under `pnpm cli evals`. The tools
// of runs and judging are a file each; those of reports are still here.

import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import { SubscribeCommand } from "../../../../../core/subscription/commands/subscribe/subscribe.command.ts";
import type { ExternalPart, ExternalTool } from "../../../../types.ts";
import { openReport, parseReport, reportView } from "../../../app/reports.ts";
import { REPORT_KINDS, type ReportStatus } from "../../../ports/store.ts";
import { GET_EVAL_RUN } from "./get-eval-run.tool.ts";
import { JUDGE_SAMPLE } from "./judge-sample.tool.ts";
import { LIST_EVAL_RUNS } from "./list-eval-runs.tool.ts";
import { reportDepsFor } from "./reports.ts";
import { RUN_EVAL } from "./run-eval.tool.ts";

const REPORT_STATUSES = ["open", "investigating", "closed"] as const;

const bad = (message: string): never => {
  throw new RefusedError(message, "invalid");
};

function externalPart(): ExternalPart {
  // The caller is the reporter; it hears an investigation it started or joined
  // the way a feedback giver hears its triage (ADR 0118, 0173).
  const REPORT_BEHAVIOUR: ExternalTool = {
    name: "report_behaviour",
    description:
      "Report something that looked wrong in a server agent or team: a bug, a bad decision, a regression, or only a doubt. The report goes to the evals team's inbox. A bug, bad-decision or regression report (and the second report on a target within a week) starts an investigation that costs money; a doubt (suspicious, other) waits for the weekly review. Name the tasks that show it. When an investigation starts you are subscribed to it and hear its verdict; list_reports shows it too.",
    inputSchema: {
      type: "object",
      properties: {
        target: {
          type: "string",
          description: "The agent id or team:<id> that did it",
        },
        task_ids: {
          type: "array",
          items: { type: "string" },
          description: "Tasks that show it, so the investigation can read them",
        },
        kind: { type: "string", enum: [...REPORT_KINDS] },
        what: { type: "string", description: "What happened, concretely" },
        expected: {
          type: "string",
          description: "What should have happened",
        },
      },
      required: ["target", "kind", "what"],
    },
    async call(deps, caller, args, session) {
      const parsed = parseReport(args);
      if ("error" in parsed) return bad(parsed.error);
      const made = openReport(reportDepsFor(deps), {
        ...parsed.action,
        reporter: caller,
      });
      if ("error" in made) return bad(made.error);
      const { report, outcome, startError } = made;
      if (report.investigationTask !== null) {
        // `human` asked for the investigation, so the reporter may not follow it
        // by the check; it hears nothing of it unless the task is its own.
        deps.subscriptions.subscribe.execute(
          new SubscribeCommand(
            { caller, session },
            `task:${report.investigationTask}`,
            "actionable",
            true,
          ),
        );
      }
      return {
        report: reportView(report),
        outcome,
        ...(startError !== undefined && {
          warning: `recorded, but its investigation did not start: ${startError}`,
        }),
        next:
          report.investigationTask !== null
            ? "you are subscribed to the investigation task; its verdict reaches you as a notice and in list_reports"
            : "it waits for the weekly review; list_reports shows its status",
      };
    },
  };

  const LIST_REPORTS: ExternalTool = {
    name: "list_reports",
    description:
      "The reports you filed with report_behaviour, newest first, with their status and, once closed, the verdict, severity and summary.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["open", "investigating", "closed"] },
      },
    },
    async call(deps, caller, args) {
      const { status } = args;
      if (
        status !== undefined &&
        !(REPORT_STATUSES as readonly unknown[]).includes(status)
      ) {
        bad(`status must be one of ${REPORT_STATUSES.join(", ")}`);
      }
      return {
        reports: deps.store.evals
          .reports({
            reporter: caller,
            ...(status !== undefined && { status: status as ReportStatus }),
          })
          .map(reportView),
      };
    },
  };

  return {
    tools: [
      RUN_EVAL,
      GET_EVAL_RUN,
      LIST_EVAL_RUNS,
      JUDGE_SAMPLE,
      REPORT_BEHAVIOUR,
      LIST_REPORTS,
    ],
    instructions:
      "When an agent or team of this server did something wrong you can see (a bug, a bad decision, a regression), file it with report_behaviour, naming the tasks that show it; a doubt is kind suspicious. list_reports shows your reports and their verdicts.",
  };
}

export const EVALS_EXTERNAL: ExternalPart = externalPart();
