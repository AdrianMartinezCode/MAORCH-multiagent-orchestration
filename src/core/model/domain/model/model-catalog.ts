import type { HealthView } from "./model-health.ts";
import type { ChainEntry, ModelEntry, RouterEntry } from "./models-config.ts";

/** What the API and the CLI show; never a key, only whether it is set. */
export type CatalogView = {
  providers: {
    name: string;
    baseURL: string;
    keyEnv?: string;
    keySet: boolean;
  }[];
  models: (ModelEntry & { name: string })[];
  chains: (ChainEntry & { name: string })[];
  routers: (RouterEntry & { name: string })[];
  health: Record<string, HealthView>;
};
