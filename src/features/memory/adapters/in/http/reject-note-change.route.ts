// The human's Reject (ADR 0169), with the page token only, as Confirm.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { RejectNoteChangeRequest } from "./reject-note-change.request.ts";

export function rejectNoteChangeRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/memory/changes/:id/reject", async (c) => {
    // A body that is no JSON reads as none.
    const request = RejectNoteChangeRequest.parse(
      await c.req.json().catch(() => null),
    );
    return c.json(
      deps.features.memory.rejectNoteChange.execute(
        request.toCommand(c.req.param("id")),
      ),
    );
  });
}
