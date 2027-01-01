import type { Hono } from "hono";
import type { CatalogView } from "../../../../core/model/domain/model/model-catalog.ts";
import type { GetModelCatalogPort } from "../../../../core/model/ports/in/get-model-catalog.port.ts";
import { GetModelCatalogQuery } from "../../../../core/model/queries/get-model-catalog/get-model-catalog.query.ts";

export type GetModelCatalogRouteDeps = {
  /** Absent for a server without a catalog, which answers an empty one. */
  getModelCatalog?: GetModelCatalogPort;
};

/** `GET /api/models`: the catalog and live health (ADR 0062); never a key, only whether it is set. */
export function getModelCatalogRoute(
  app: Hono,
  { getModelCatalog }: GetModelCatalogRouteDeps,
): void {
  app.get("/api/models", (c) => {
    const empty: CatalogView = {
      providers: [],
      models: [],
      chains: [],
      routers: [],
      health: {},
    };
    return c.json(
      getModelCatalog?.execute(new GetModelCatalogQuery()) ?? empty,
    );
  });
}
