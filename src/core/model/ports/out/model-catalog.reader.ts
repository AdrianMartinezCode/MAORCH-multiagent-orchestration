import type { CatalogView } from "../../domain/model/model-catalog.ts";
import type { NameKind } from "../../domain/model/model-name.ts";

export interface ModelCatalogReader {
  /** The configured providers, models, chains, routers and their health. */
  view(): CatalogView;
  /** Undefined for a name the config does not know. */
  kind(name: string): NameKind | undefined;
}
