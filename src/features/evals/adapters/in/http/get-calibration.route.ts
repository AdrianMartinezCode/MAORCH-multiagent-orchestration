// How each judge agrees with the labels.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetCalibrationQuery } from "../../../queries/get-calibration/get-calibration.query.ts";

export function getCalibrationRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/calibration", (c) =>
    c.json(
      deps.features.evals.labels.getCalibration.execute(
        new GetCalibrationQuery(c.req.query("rubric")),
      ),
    ),
  );
}
