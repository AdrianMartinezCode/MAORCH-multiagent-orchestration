import { APPROVED_RULE } from "../../../gate/domain/model/approved-rule.ts";
import type { GateResult } from "../../../gate/domain/model/gate-result.ts";
import { describeDecision } from "../../../gate/domain/model/gate-result.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Approval } from "../../domain/model/approval.ts";
import type { RequestApprovalPort } from "../../ports/in/request-approval.port.ts";
import type {
  SettleApprovalPort,
  Settled,
} from "../../ports/in/settle-approval.port.ts";
import type { ActionKeyFactory } from "../../ports/out/action-key.factory.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import { RequestApprovalCommand } from "../request-approval/request-approval.command.ts";
import type { SettleApprovalCommand } from "./settle-approval.command.ts";

export class SettleApprovalUseCase implements SettleApprovalPort {
  constructor(
    private readonly approvals: Pick<ApprovalRepository, "grantFor" | "save">,
    private readonly unitOfWork: UnitOfWork,
    private readonly requestApproval: RequestApprovalPort,
    private readonly actionKeys: ActionKeyFactory,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  execute(command: SettleApprovalCommand): Settled {
    const { input, result, audited, trigger } = command;
    const key = this.actionKeys.keyOf(input);
    // Nothing to read or write, so no write lock is taken.
    if (result.rule !== APPROVED_RULE && result.decision !== "ask") {
      return { result, text: describeDecision(result) };
    }
    const { current, requested } = this.unitOfWork.run(() => {
      let current: GateResult = result;
      // Another call used it between the gate's answer and now: ask again.
      if (result.rule === APPROVED_RULE && !this.spendGrant(input.agent, key)) {
        current = { decision: "ask", rule: APPROVED_RULE };
      }
      if (current.decision !== "ask") return { current, requested: null };
      const requested = this.requestApproval.execute(
        new RequestApprovalCommand({
          agent: input.agent,
          thread: trigger.thread,
          messageId: trigger.id,
          action: audited.action,
          args: audited.args,
          key,
          rule: current.rule,
        }),
      );
      return { current, requested };
    });
    if (!requested) {
      return { result: current, text: describeDecision(current) };
    }
    const { approval, created } = requested;
    if (created) this.events.publish({ type: "approval_requested", approval });
    return {
      result: current,
      text: `needs approval (request ${approval.id}); end your turn, you will get a message when it is decided`,
    };
  }

  /** Uses the grant, if there is one. */
  private spendGrant(agent: string, key: string): boolean {
    const grant = this.approvals.grantFor(agent, key);
    const used = grant && Approval.use(grant);
    if (!used) return false;
    this.approvals.save(used);
    return true;
  }
}
