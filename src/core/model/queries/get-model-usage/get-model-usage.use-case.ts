import { namedModel } from "../../../agent/domain/model/agent-spec.ts";
import type { ListAgentSpecsPort } from "../../../agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../../../agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { ModelUsage, ModelUser } from "../../domain/model/model-usage.ts";
import type { FindModelKindPort } from "../../ports/in/find-model-kind.port.ts";
import type { GetModelCatalogPort } from "../../ports/in/get-model-catalog.port.ts";
import type { GetModelUsagePort } from "../../ports/in/get-model-usage.port.ts";
import { FindModelKindQuery } from "../find-model-kind/find-model-kind.query.ts";
import { GetModelCatalogQuery } from "../get-model-catalog/get-model-catalog.query.ts";
import type { GetModelUsageQuery } from "./get-model-usage.query.ts";

export class GetModelUsageUseCase implements GetModelUsagePort {
  constructor(
    private readonly getModelCatalog: GetModelCatalogPort,
    private readonly listSpecs: ListAgentSpecsPort,
    private readonly findModelKind: FindModelKindPort,
  ) {}

  execute(_query: GetModelUsageQuery): ModelUsage {
    const catalog = this.getModelCatalog.execute(new GetModelCatalogQuery());
    const users = this.listSpecs
      .execute(new ListAgentSpecsQuery())
      .flatMap((spec): ModelUser[] => {
        const named = namedModel(spec);
        if (!named) return [];
        // An agy agent's model is one of agy's slugs, not a catalog name.
        const kind =
          named.of === "agy"
            ? "antigravity-cli"
            : this.findModelKind.execute(new FindModelKindQuery(named.name));
        return [{ id: spec.id, model: named.name, kind }];
      });
    return { catalog, users };
  }
}
