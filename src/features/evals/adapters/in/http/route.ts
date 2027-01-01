// Scorecards over HTTP (ADR 0162 §2): one target's, or every agent's and team's.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import {
  parseSince,
  scorecardsView,
  scorecardTargets,
} from "../../../app/view.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import { scorecardSources, scorecardsInput } from "../../out/fs/scorecards.ts";
import { gitVersionsFor } from "../../out/git/git-versions.ts";
import { changeLabellingSettingsRoute } from "./change-labelling-settings.route.ts";
import { countLabelQueueRoute } from "./count-label-queue.route.ts";
import { getCalibrationRoute } from "./get-calibration.route.ts";
import { getEvalRunRoute } from "./get-eval-run.route.ts";
import { getReportRoute } from "./get-report.route.ts";
import { listEvalRunsRoute } from "./list-eval-runs.route.ts";
import { listLabelQueueRoute } from "./list-label-queue.route.ts";
import { listLabellingItemsRoute } from "./list-labelling-items.route.ts";
import { listReportsRoute } from "./list-reports.route.ts";
import { openReportRoute } from "./open-report.route.ts";
import { recordLabelRoute } from "./record-label.route.ts";

const STATUS = { not_found: 404, bad_request: 400 } as const;

export function evalsRoutes(app: Hono, deps: FeatureDeps): void {
  // The git history of each target's folder is read first, with async `git log`
  // calls, so the server answers other requests meanwhile (ADR 0171).
  app.get("/api/evals/scorecards", async (c) => {
    try {
      const target = c.req.query("target");
      const bucket = c.req.query("bucket");
      const since = parseSince(c.req.query("since"), deps.clock.now());
      const query = {
        ...(target && { target }),
        ...(bucket !== undefined && { bucket }),
        since,
      };
      const input = scorecardsInput(scorecardSources(deps), deps.store.evals);
      const versions = await gitVersionsFor(
        scorecardTargets(input, query).map((t) => t.dir),
        since ?? undefined,
      );
      return c.json(scorecardsView({ ...input, versions }, query));
    } catch (e) {
      if (e instanceof ScorecardsError)
        return c.json({ error: e.message }, STATUS[e.code]);
      throw e;
    }
  });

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
