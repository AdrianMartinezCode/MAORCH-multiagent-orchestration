// Scorecards over HTTP (ADR 0162 §2): one target's, or every agent's and team's.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import { parseSince } from "../../../domain/model/since.ts";
import { GetScorecardsQuery } from "../../../queries/get-scorecards/get-scorecards.query.ts";
import { ReadTargetHistoriesQuery } from "../../../queries/read-target-histories/read-target-histories.query.ts";

const STATUS = { not_found: 404, bad_request: 400 } as const;

export function getScorecardsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features" | "clock">,
): void {
  // The git history of each target's folder is read first, with async `git log`
  // calls, so the server answers other requests meanwhile (ADR 0171).
  app.get("/api/evals/scorecards", async (c) => {
    const { readTargetHistories, getScorecards } =
      deps.features.evals.scorecards;
    try {
      const target = c.req.query("target");
      const bucket = c.req.query("bucket");
      const since = parseSince(c.req.query("since"), deps.clock.now());
      const request = {
        ...(target && { target }),
        ...(bucket !== undefined && { bucket }),
        since,
      };
      const histories = await readTargetHistories.execute(
        new ReadTargetHistoriesQuery(request),
      );
      return c.json(
        getScorecards.execute(new GetScorecardsQuery(request, histories)),
      );
    } catch (e) {
      if (e instanceof ScorecardsError)
        return c.json({ error: e.message }, STATUS[e.code]);
      throw e;
    }
  });
}
