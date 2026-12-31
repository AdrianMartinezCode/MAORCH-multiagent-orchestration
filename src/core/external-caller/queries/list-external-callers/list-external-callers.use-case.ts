import type { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { ListExternalCallersPort } from "../../ports/in/list-external-callers.port.ts";
import type { ExternalCallerRepository } from "../../ports/out/external-caller.repository.ts";
import type { ListExternalCallersQuery } from "./list-external-callers.query.ts";

export class ListExternalCallersUseCase implements ListExternalCallersPort {
  constructor(
    private readonly externals: Pick<ExternalCallerRepository, "list">,
  ) {}

  execute(_query: ListExternalCallersQuery): ExternalCaller[] {
    return this.externals.list();
  }
}
