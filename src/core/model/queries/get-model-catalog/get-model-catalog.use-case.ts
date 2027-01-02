import type { CatalogView } from "../../domain/model/model-catalog.ts";
import type { GetModelCatalogPort } from "../../ports/in/get-model-catalog.port.ts";
import type { ModelCatalogReader } from "../../ports/out/model-catalog.reader.ts";
import type { GetModelCatalogQuery } from "./get-model-catalog.query.ts";

export class GetModelCatalogUseCase implements GetModelCatalogPort {
  constructor(private readonly catalog: Pick<ModelCatalogReader, "view">) {}

  execute(_query: GetModelCatalogQuery): CatalogView {
    return this.catalog.view();
  }
}
