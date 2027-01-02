import type { RemoveExternalCallerPort } from "../../ports/in/remove-external-caller.port.ts";
import type { ExternalCallerRepository } from "../../ports/out/external-caller.repository.ts";
import type { RemoveExternalCallerCommand } from "./remove-external-caller.command.ts";

export class RemoveExternalCallerUseCase implements RemoveExternalCallerPort {
  constructor(
    private readonly externals: Pick<ExternalCallerRepository, "remove">,
  ) {}

  execute({ name }: RemoveExternalCallerCommand): boolean {
    return this.externals.remove(name);
  }
}
