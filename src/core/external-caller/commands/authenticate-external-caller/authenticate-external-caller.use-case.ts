import type { Clock } from "../../../../ports/clock.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { AuthenticateExternalCallerPort } from "../../ports/in/authenticate-external-caller.port.ts";
import type { ExternalCallerRepository } from "../../ports/out/external-caller.repository.ts";
import type { AuthenticateExternalCallerCommand } from "./authenticate-external-caller.command.ts";

export class AuthenticateExternalCallerUseCase
  implements AuthenticateExternalCallerPort
{
  constructor(
    private readonly externals: Pick<
      ExternalCallerRepository,
      "byToken" | "save"
    >,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ token }: AuthenticateExternalCallerCommand): ExternalCaller | null {
    if (!token) return null;
    return this.unitOfWork.run(() => {
      const caller = this.externals.byToken(token);
      if (!caller) return null;
      const seen = ExternalCaller.seen(
        caller,
        new Date(this.clock.now()).toISOString(),
      );
      this.externals.save(seen);
      return seen;
    });
  }
}
