import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListNoteChangesQuery } from "../../../queries/list-note-changes/list-note-changes.query.ts";

export function listNoteChangesRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/memory/changes", (c) =>
    c.json(
      deps.features.memory.listNoteChanges.execute(
        new ListNoteChangesQuery(c.req.query("status") === "all"),
      ),
    ),
  );
}
