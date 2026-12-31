import type { Hono } from "hono";
import type { ListRulesPort } from "../../../../core/gate/ports/in/list-rules.port.ts";
import { ListRulesQuery } from "../../../../core/gate/queries/list-rules/list-rules.query.ts";

export function listRulesRoute(app: Hono, listRules: ListRulesPort): void {
  app.get("/api/gate/rules", (c) =>
    c.json(listRules.execute(new ListRulesQuery())),
  );
}
