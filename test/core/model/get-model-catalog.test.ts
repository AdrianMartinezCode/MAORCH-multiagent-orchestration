import { describe, expect, it } from "vitest";
import type { CatalogView } from "../../../src/core/model/domain/model/model-catalog.ts";
import type { ModelCatalogReader } from "../../../src/core/model/ports/out/model-catalog.reader.ts";
import { GetModelCatalogQuery } from "../../../src/core/model/queries/get-model-catalog/get-model-catalog.query.ts";
import { GetModelCatalogUseCase } from "../../../src/core/model/queries/get-model-catalog/get-model-catalog.use-case.ts";

const view: CatalogView = {
  providers: [{ name: "p", baseURL: "u", keySet: true }],
  models: [{ name: "g", provider: "p", model: "llama" }],
  chains: [],
  routers: [],
  health: {},
};

const catalog: Pick<ModelCatalogReader, "view"> = { view: () => view };

describe("get model catalog", () => {
  it("answers the reader's view", () => {
    const useCase = new GetModelCatalogUseCase(catalog);
    expect(useCase.execute(new GetModelCatalogQuery())).toEqual(view);
  });
});
