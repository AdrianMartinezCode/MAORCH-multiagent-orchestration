import type {
  ModelEvent,
  ModelRequest,
} from "../../../core/model/domain/model/model-call.ts";
import { pickRoute } from "../../../core/model/domain/model/model-route.ts";
import type { RouterEntry } from "../../../core/model/domain/model/models-config.ts";
import type { ModelGateway } from "../../../core/model/ports/out/model.gateway.ts";

// A task router (ADR 0062). Rules are evaluated on every model call.

export class RouterModelGateway implements ModelGateway {
  constructor(
    readonly id: string,
    private readonly router: RouterEntry,
    /** Resolves a target (model, chain or inline chain) to its adapter. */
    private readonly resolve: (target: string) => ModelGateway,
  ) {}

  async *complete(req: ModelRequest): AsyncIterable<ModelEvent> {
    const { rule, target } = pickRoute(this.router, req);
    yield { type: "route", router: this.id, rule, target };
    yield* this.resolve(target).complete(req);
  }

  cost(): number {
    return 0; // the target reports its own cost in `done`
  }
}
