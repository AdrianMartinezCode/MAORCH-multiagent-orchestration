import type {
  ModelEvent,
  ModelRequest,
  Usage,
} from "../../domain/model/model-call.ts";

/** The only way the loop talks to a model (ADR 0001). */
export interface ModelGateway {
  id: string;
  /** One model call. `req.model` is informational; the adapter uses its own configured model. */
  complete(req: ModelRequest): AsyncIterable<ModelEvent>;
  cost(usage: Usage): number;
  /** The model's context window in tokens, from `context` in `config/models.json` (ADR 0053). */
  readonly contextWindow?: number;
}
