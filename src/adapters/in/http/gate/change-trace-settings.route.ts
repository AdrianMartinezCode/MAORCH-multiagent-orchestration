import type { Hono } from "hono";
import type { ChangeTraceSettingsPort } from "../../../../core/gate/ports/in/change-trace-settings.port.ts";
import { ChangeTraceSettingsRequest } from "./change-trace-settings.request.ts";

export function changeTraceSettingsRoute(
  app: Hono,
  changeTraceSettings: ChangeTraceSettingsPort,
): void {
  app.put("/api/settings/gate-traces", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const command = ChangeTraceSettingsRequest.parse(body).toCommand();
    return c.json(changeTraceSettings.execute(command));
  });
}
