import type { Hono } from "hono";
import type { ListLogPort } from "../../../../core/gate/ports/in/list-log.port.ts";
import { ListLogRequest } from "./list-log.request.ts";

export function listLogRoute(app: Hono, listLog: ListLogPort): void {
  app.get("/api/log", (c) => {
    const query = ListLogRequest.parse((k) => c.req.query(k)).toQuery();
    return c.json(listLog.execute(query));
  });
}
