import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { GrantApprovalsPort } from "../../ports/in/grant-approvals.port.ts";
import type { ExternalCallerRepository } from "../../ports/out/external-caller.repository.ts";
import type { GrantApprovalsCommand } from "./grant-approvals.command.ts";

export class GrantApprovalsUseCase implements GrantApprovalsPort {
  constructor(
    private readonly externals: Pick<ExternalCallerRepository, "get" | "save">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ name, on }: GrantApprovalsCommand): boolean {
    return this.unitOfWork.run(() => {
      const caller = this.externals.get(name);
      if (!caller) return false;
      this.externals.save(ExternalCaller.withGrant(caller, on));
      return true;
    });
  }
}
