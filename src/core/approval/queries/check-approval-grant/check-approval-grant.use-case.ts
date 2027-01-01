import type { FindExternalCallerPort } from "../../../external-caller/ports/in/find-external-caller.port.ts";
import { FindExternalCallerQuery } from "../../../external-caller/queries/find-external-caller/find-external-caller.query.ts";
import { externalName } from "../../../shared/external-name.ts";
import type { CheckApprovalGrantPort } from "../../ports/in/check-approval-grant.port.ts";
import type { CheckApprovalGrantQuery } from "./check-approval-grant.query.ts";

export class CheckApprovalGrantUseCase implements CheckApprovalGrantPort {
  constructor(private readonly findExternalCaller: FindExternalCallerPort) {}

  execute({ caller }: CheckApprovalGrantQuery): boolean {
    const name = externalName(caller);
    if (name === null) return false;
    const found = this.findExternalCaller.execute(
      new FindExternalCallerQuery(name),
    );
    return found?.canApprove === true;
  }
}
