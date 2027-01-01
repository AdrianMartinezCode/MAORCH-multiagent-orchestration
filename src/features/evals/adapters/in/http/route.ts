// The evals routes, in the order they are registered.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { changeLabellingSettingsRoute } from "./change-labelling-settings.route.ts";
import { countLabelQueueRoute } from "./count-label-queue.route.ts";
import { getCalibrationRoute } from "./get-calibration.route.ts";
import { getEvalRunRoute } from "./get-eval-run.route.ts";
import { getReportRoute } from "./get-report.route.ts";
import { getScorecardsRoute } from "./get-scorecards.route.ts";
import { listEvalRunsRoute } from "./list-eval-runs.route.ts";
import { listLabelQueueRoute } from "./list-label-queue.route.ts";
import { listLabellingItemsRoute } from "./list-labelling-items.route.ts";
import { listReportsRoute } from "./list-reports.route.ts";
import { openReportRoute } from "./open-report.route.ts";
import { recordLabelRoute } from "./record-label.route.ts";

export function evalsRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "features" | "clock">,
): void {
  getScorecardsRoute(app, deps);

  recordLabelRoute(app, deps);
  listLabelQueueRoute(app, deps);
  countLabelQueueRoute(app, deps);
  listLabellingItemsRoute(app, deps);
  changeLabellingSettingsRoute(app, deps);
  getCalibrationRoute(app, deps);

  listEvalRunsRoute(app, deps);
  getEvalRunRoute(app, deps);

  listReportsRoute(app, deps);
  getReportRoute(app, deps);
  openReportRoute(app, deps);
}
