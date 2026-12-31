import type { Repositories } from "../../../../ports/store/store.ts";
import type { CheckApprovalGrantPort } from "../../ports/in/check-approval-grant.port.ts";
import type { CheckApprovalGrantQuery } from "./check-approval-grant.query.ts";

export class CheckApprovalGrantUseCase implements CheckApprovalGrantPort {
  constructor(
    private readonly externals: Pick<Repositories["externals"], "get">,
  ) {}

  execute({ caller }: CheckApprovalGrantQuery): boolean {
    if (!caller.startsWith("external:")) return false;
    const name = caller.slice("external:".length);
    return this.externals.get(name)?.canApprove === true;
  }
}
