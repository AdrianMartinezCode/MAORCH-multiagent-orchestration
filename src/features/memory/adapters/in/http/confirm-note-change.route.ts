// The human's Confirm (ADR 0169). It takes the page token only, like every
// /api route: an outside session's token is refused before it runs, and
// `decide_approval` never reaches it.
import type { Hono } from "hono";
import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { RouteEnv } from "../../../../adapter-types.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ConfirmNoteChangeCommand } from "../../../commands/confirm-note-change/confirm-note-change.command.ts";

export function confirmNoteChangeRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
  env: RouteEnv,
): void {
  app.post("/api/memory/changes/:id/confirm", (c) =>
    c.json(
      deps.features.memory.confirmNoteChange.execute(
        new ConfirmNoteChangeCommand(
          env.memoryRoot ?? defaultMemoryRoot(),
          c.req.param("id"),
        ),
      ),
    ),
  );
}
