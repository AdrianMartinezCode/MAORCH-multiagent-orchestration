// A person opens a report; the investigation, when one is due, is a task a
// running server carries out.
import type { Hono } from "hono";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { OpenReportCommand } from "../../../commands/open-report/open-report.command.ts";
import { reportView } from "../../../domain/model/report-view.ts";
import { parseReport } from "../turn/report.args.ts";

export function openReportRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/evals/reports", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const args = (
      typeof body === "object" && body !== null ? body : {}
    ) as Record<string, unknown>;
    const parsed = parseReport(args);
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);
    try {
      const made = deps.features.evals.reports.openReport.execute(
        new OpenReportCommand({ ...parsed.action, reporter: "human" }),
      );
      return c.json({
        report: reportView(made.report),
        outcome: made.outcome,
        ...(made.startError !== undefined && {
          warning: `recorded, but its investigation did not start: ${made.startError}`,
        }),
      });
    } catch (e) {
      // Every refusal answers 400, an unknown target too.
      if (e instanceof DomainError) return c.json({ error: e.message }, 400);
      throw e;
    }
  });
}
