import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { TrustAnswersPort } from "../../ports/in/trust-answers.port.ts";
import type { ExternalCallerRepository } from "../../ports/out/external-caller.repository.ts";
import type { TrustAnswersCommand } from "./trust-answers.command.ts";

export class TrustAnswersUseCase implements TrustAnswersPort {
  constructor(
    private readonly externals: Pick<ExternalCallerRepository, "get" | "save">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ name, on }: TrustAnswersCommand): boolean {
    return this.unitOfWork.run(() => {
      const caller = this.externals.get(name);
      if (!caller) return false;
      this.externals.save(ExternalCaller.withTrust(caller, on));
      return true;
    });
  }
}
