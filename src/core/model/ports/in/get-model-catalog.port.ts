import type { UseCase } from "../../../shared/use-case.ts";
import type { CatalogView } from "../../domain/model/model-catalog.ts";
import type { GetModelCatalogQuery } from "../../queries/get-model-catalog/get-model-catalog.query.ts";

/** The catalog as the API and the CLI show it. */
export interface GetModelCatalogPort
  extends UseCase<GetModelCatalogQuery, CatalogView> {}
