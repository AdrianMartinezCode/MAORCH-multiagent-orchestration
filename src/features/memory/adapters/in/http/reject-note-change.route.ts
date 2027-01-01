// The human's Reject (ADR 0169), with the page token only, as Confirm.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { RejectNoteChangeCommand } from "../../../commands/reject-note-change/reject-note-change.command.ts";

export function rejectNoteChangeRoute(app: Hono, deps: FeatureDeps): void {
  app.post("/api/memory/changes/:id/reject", async (c) => {
    // No body, or one that is no JSON, rejects with no reason.
    const body = (await c.req.json().catch(() => null)) as {
      reason?: unknown;
    } | null;
    const reason = body?.reason;
    if (reason !== undefined && typeof reason !== "string") {
      return c.json({ error: 'expected JSON { "reason"?: string }' }, 400);
    }
    return c.json(
      deps.features.memory.rejectNoteChange.execute(
        new RejectNoteChangeCommand(c.req.param("id"), reason),
      ),
    );
  });
}
