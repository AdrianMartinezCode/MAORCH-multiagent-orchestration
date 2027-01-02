import type { Hono } from "hono";
import type { FindRuleEntityPort } from "../../../../core/gate/ports/in/find-rule-entity.port.ts";
import { FindRuleEntityRequest } from "./find-rule-entity.request.ts";

export function findRuleEntityRoute(
  app: Hono,
  findRuleEntity: FindRuleEntityPort,
): void {
  app.get("/api/gate/rules/:entity", (c) => {
    const request = FindRuleEntityRequest.parse(c.req.param("entity"));
    const entity = findRuleEntity.execute(request.toQuery());
    return entity ? c.json(entity) : c.json({ error: "not_found" }, 404);
  });
}
