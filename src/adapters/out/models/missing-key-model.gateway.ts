import type { ModelEvent } from "../../../core/model/domain/model/model-call.ts";
import type { ModelGateway } from "../../../core/model/ports/out/model.gateway.ts";

/** Stands in for a model whose key is missing: a chain skips it like a 401. */
export class MissingKeyModelGateway implements ModelGateway {
  constructor(
    readonly id: string,
    private readonly env: string,
  ) {}
  // biome-ignore lint/correctness/useYield: always throws
  async *complete(): AsyncIterable<ModelEvent> {
    throw Object.assign(
      new Error(`${this.env} is not set (see config/env.example)`),
      {
        status: 401,
      },
    );
  }
  cost(): number {
    return 0;
  }
}
