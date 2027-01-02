import type { Clock } from "../../../shared/clock.ts";
import type { IdGenerator } from "../../../shared/id.generator.ts";
import { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { AddExternalCallerPort } from "../../ports/in/add-external-caller.port.ts";
import type { ExternalCallerRepository } from "../../ports/out/external-caller.repository.ts";
import type { AddExternalCallerCommand } from "./add-external-caller.command.ts";

export class AddExternalCallerUseCase implements AddExternalCallerPort {
  constructor(
    private readonly externals: Pick<ExternalCallerRepository, "add">,
    private readonly ids: Pick<IdGenerator, "token">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ name, canApprove }: AddExternalCallerCommand) {
    const externalCaller = ExternalCaller.create({
      name,
      canApprove,
      at: new Date(this.clock.now()).toISOString(),
    });
    const token = this.ids.token();
    this.externals.add(externalCaller, token);
    return { externalCaller, token };
  }
}
