// Memory over HTTP (ADR 0151, 0169): every agent's notes by project, the
// human's Claude Code notes for a repo, and the changes waiting for the human.
import type { Hono } from "hono";
import type { RouteEnv } from "../../../../adapter-types.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { confirmNoteChangeRoute } from "./confirm-note-change.route.ts";
import { getMemoryOverviewRoute } from "./get-memory-overview.route.ts";
import { getPersonalNotesRoute } from "./get-personal-notes.route.ts";
import { listNoteChangesRoute } from "./list-note-changes.route.ts";
import { rejectNoteChangeRoute } from "./reject-note-change.route.ts";

export function memoryRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
  env: RouteEnv,
): void {
  getMemoryOverviewRoute(app, deps, env);
  getPersonalNotesRoute(app, deps);
  listNoteChangesRoute(app, deps);
  confirmNoteChangeRoute(app, deps, env);
  rejectNoteChangeRoute(app, deps);
}
