import type { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { FindExternalCallerPort } from "../../ports/in/find-external-caller.port.ts";
import type { ExternalCallerRepository } from "../../ports/out/external-caller.repository.ts";
import type { FindExternalCallerQuery } from "./find-external-caller.query.ts";

export class FindExternalCallerUseCase implements FindExternalCallerPort {
  constructor(
    private readonly externals: Pick<ExternalCallerRepository, "get">,
  ) {}

  execute({ name }: FindExternalCallerQuery): ExternalCaller | null {
    return this.externals.get(name);
  }
}
