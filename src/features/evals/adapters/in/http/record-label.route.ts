// The human's label of a judged task: it joins the calibration of its judge.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { RecordLabelCommand } from "../../../commands/record-label/record-label.command.ts";
import { LabelError } from "../../../domain/errors/label.error.ts";

export function recordLabelRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/evals/labels", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const o = (typeof body === "object" && body !== null ? body : {}) as Record<
      string,
      unknown
    >;
    for (const field of ["task_id", "rubric"] as const) {
      if (typeof o[field] !== "string" || o[field] === "") {
        return c.json({ error: `${field} is required` }, 400);
      }
    }
    try {
      return c.json(
        deps.features.evals.labels.recordLabel.execute(
          new RecordLabelCommand(
            o.task_id as string,
            o.rubric as string,
            typeof o.verdict === "string" ? o.verdict : "",
            "human",
          ),
        ),
      );
    } catch (e) {
      if (e instanceof LabelError) return c.json({ error: e.message }, 400);
      throw e;
    }
  });
}
