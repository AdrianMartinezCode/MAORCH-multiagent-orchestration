import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetPersonalNotesQuery } from "../../../queries/get-personal-notes/get-personal-notes.query.ts";

export function getPersonalNotesRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/memory/claude", (c) => {
    const path = c.req.query("path");
    if (!path) return c.json({ error: "path is required" }, 400);
    return c.json(
      deps.features.memory.getPersonalNotes.execute(
        new GetPersonalNotesQuery(path),
      ),
    );
  });
}
