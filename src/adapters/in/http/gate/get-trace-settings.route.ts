import type { Hono } from "hono";
import type { GetTraceSettingsPort } from "../../../../core/gate/ports/in/get-trace-settings.port.ts";
import { GetTraceSettingsQuery } from "../../../../core/gate/queries/get-trace-settings/get-trace-settings.query.ts";
import { traceSettingsResponse } from "./trace-settings.response.ts";

export function getTraceSettingsRoute(
  app: Hono,
  getTraceSettings: GetTraceSettingsPort,
): void {
  app.get("/api/settings/gate-traces", (c) => {
    const report = getTraceSettings.execute(new GetTraceSettingsQuery());
    return c.json(traceSettingsResponse(report));
  });
}
