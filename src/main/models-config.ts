// The models config (ADR 0062). `ModelAdapter` is in `ports/model.ts` and
// `createModel` in `main/create-model.ts`.
export { loadModelsConfig } from "../adapters/out/definitions/models.ts";
export {
  type ModelEntry,
  type ModelsConfig,
  parseModelsConfig,
} from "../core/model/domain/model/models-config.ts";
