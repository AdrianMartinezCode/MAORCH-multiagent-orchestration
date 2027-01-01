// `report_behaviour` of an outside session (ADR 0173). The caller is the
// reporter; it hears an investigation it started or joined the way a feedback
// giver hears its triage (ADR 0118, 0173).

import { DomainError } from "../../../../../core/shared/domain.error.ts";
import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import { SubscribeCommand } from "../../../../../core/subscription/commands/subscribe/subscribe.command.ts";
import type { ExternalTool } from "../../../../types.ts";
import { OpenReportCommand } from "../../../commands/open-report/open-report.command.ts";
import { REPORT_KINDS } from "../../../domain/model/report.ts";
import { reportView } from "../../../domain/model/report-view.ts";
import { parseReport } from "../turn/report.args.ts";

export const REPORT_BEHAVIOUR_EXTERNAL: ExternalTool = {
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
    if ("error" in parsed) throw new RefusedError(parsed.error, "invalid");
    let made: ReturnType<typeof deps.features.evals.reports.openReport.execute>;
    try {
      made = deps.features.evals.reports.openReport.execute(
        new OpenReportCommand({ ...parsed.action, reporter: caller }),
      );
    } catch (e) {
      if (e instanceof DomainError) {
        throw new RefusedError(e.message, "invalid");
      }
      throw e;
    }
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
