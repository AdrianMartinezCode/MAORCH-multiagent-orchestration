import { describe, expect, it } from "vitest";
import type { ModelCatalogReader } from "../../../src/core/model/ports/out/model-catalog.reader.ts";
import { FindModelKindQuery } from "../../../src/core/model/queries/find-model-kind/find-model-kind.query.ts";
import { FindModelKindUseCase } from "../../../src/core/model/queries/find-model-kind/find-model-kind.use-case.ts";

const catalog: Pick<ModelCatalogReader, "kind"> = {
  kind: (name) => (name === "g" ? "model" : undefined),
};

describe("find model kind", () => {
  it("answers the kind of the asked name, undefined for an unknown one", () => {
    const useCase = new FindModelKindUseCase(catalog);
    expect(useCase.execute(new FindModelKindQuery("g"))).toBe("model");
    expect(useCase.execute(new FindModelKindQuery("x"))).toBeUndefined();
  });
});
