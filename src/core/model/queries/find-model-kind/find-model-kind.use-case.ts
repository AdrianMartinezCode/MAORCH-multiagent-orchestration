import type { NameKind } from "../../domain/model/model-name.ts";
import type { FindModelKindPort } from "../../ports/in/find-model-kind.port.ts";
import type { ModelCatalogReader } from "../../ports/out/model-catalog.reader.ts";
import type { FindModelKindQuery } from "./find-model-kind.query.ts";

export class FindModelKindUseCase implements FindModelKindPort {
  constructor(private readonly catalog: Pick<ModelCatalogReader, "kind">) {}

  execute({ name }: FindModelKindQuery): NameKind | undefined {
    return this.catalog.kind(name);
  }
}
