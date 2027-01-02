import { systemClock } from "../adapters/out/system/system-clock.ts";
import type { ModelsConfig } from "../core/model/domain/model/models-config.ts";
import type { ModelGateway } from "../core/model/ports/out/model.gateway.ts";
import { modelCatalog } from "./model.module.ts";

/**
 * The adapter for one name: a model, chain, router or inline chain (ADR 0062).
 * Keys and URLs come from the environment. A long-lived caller should keep one
 * `modelCatalog` instead, so chains share their health.
 */
export function createModel(
  name: string,
  config: ModelsConfig,
  env: NodeJS.ProcessEnv = process.env,
): ModelGateway {
  return modelCatalog(config, systemClock, env).get(name);
}
