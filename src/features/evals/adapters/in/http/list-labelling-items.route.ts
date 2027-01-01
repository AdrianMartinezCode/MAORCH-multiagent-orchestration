// Automatic labelling (L2): the judged items and the dispatcher's settings.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import {
  isLabellingState,
  LABELLING_STATES,
} from "../../../domain/model/labelling-item.ts";
import { ListLabellingItemsQuery } from "../../../queries/list-labelling-items/list-labelling-items.query.ts";

/** A query number of at least `min`; undefined when not asked, null when bad. */
function wholeQuery(
  raw: string | undefined,
  min: number,
): number | null | undefined {
  if (raw === undefined) return undefined;
  const n = Number(raw);
  return raw.trim() !== "" && Number.isInteger(n) && n >= min ? n : null;
}

export function listLabellingItemsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/labelling", (c) => {
    const state = c.req.query("state");
    if (state && !isLabellingState(state)) {
      return c.json(
        { error: `state must be one of ${LABELLING_STATES.join(", ")}` },
        400,
      );
    }
    const limit = wholeQuery(c.req.query("limit"), 1);
    if (limit === null) {
      return c.json({ error: "limit must be a whole number above 0" }, 400);
    }
    const offset = wholeQuery(c.req.query("offset"), 0);
    if (offset === null) {
      return c.json({ error: "offset must be a whole number, 0 or more" }, 400);
    }
    const rubric = c.req.query("rubric");
    return c.json(
      deps.features.evals.labelling.listLabellingItems.execute(
        new ListLabellingItemsQuery({
          ...(state && isLabellingState(state) && { state }),
          ...(rubric && { rubric }),
          ...(limit !== undefined && { limit }),
          ...(offset !== undefined && { offset }),
        }),
      ),
    );
  });
}
