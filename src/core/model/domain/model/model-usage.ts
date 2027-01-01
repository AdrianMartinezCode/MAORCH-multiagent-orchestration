import type { CatalogView } from "./model-catalog.ts";
import type { NameKind } from "./model-name.ts";

/** An agent that uses a model, and what its name stands for; unset for a name the catalog lacks. */
export type ModelUser = {
  readonly id: string;
  readonly model: string;
  readonly kind: NameKind | "antigravity-cli" | undefined;
};

/** The catalog and who uses it. */
export type ModelUsage = {
  readonly catalog: CatalogView;
  readonly users: ModelUser[];
};
