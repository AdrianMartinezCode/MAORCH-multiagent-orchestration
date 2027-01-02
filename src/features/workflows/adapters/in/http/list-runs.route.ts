import type { Hono } from "hono";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { RunListResponse } from "../../../../../contract/runs.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListRunsQuery } from "../../../queries/list-runs/list-runs.query.ts";

const NEWEST = 20;

function limitOf(raw: string | undefined): number {
  if (raw === undefined) return NEWEST;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw wrongShape("limit must be a positive integer", "limit");
  }
  return n;
}

export function listRunsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/workflow-runs", (c) => {
    const { task, shape, before } = c.req.query();
    const list: RunListResponse = deps.features.runs.list.execute(
      new ListRunsQuery(
        "human",
        task ? { task } : "all",
        limitOf(c.req.query("limit")),
        undefined,
        { ...(shape && { shape }), ...(before && { before }) },
      ),
    );
    return c.json(list);
  });
}
