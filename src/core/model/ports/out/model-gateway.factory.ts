import type { ModelGateway } from "./model.gateway.ts";

export interface ModelGatewayFactory {
  /** The gateway of a configured name: a model, chain, router or inline chain. */
  get(name: string): ModelGateway;
}
