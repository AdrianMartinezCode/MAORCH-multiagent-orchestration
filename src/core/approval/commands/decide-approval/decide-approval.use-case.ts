import { AnnounceEndedThreadsCommand } from "../../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { DismissStaleWaitsCommand } from "../../../message/commands/dismiss-stale-waits/dismiss-stale-waits.command.ts";
import { SendMessageCommand } from "../../../message/commands/send-message/send-message.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../../../message/ports/in/dismiss-stale-waits.port.ts";
import type { FindMessagePort } from "../../../message/ports/in/find-message.port.ts";
import type { SendMessagePort } from "../../../message/ports/in/send-message.port.ts";
import { FindMessageQuery } from "../../../message/queries/find-message/find-message.query.ts";
import type { Caller } from "../../../shared/caller.ts";
import type { Clock } from "../../../shared/clock.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { ApprovalNotFoundError } from "../../domain/errors/approval-not-found.error.ts";
import { ApprovalNotPendingError } from "../../domain/errors/approval-not-pending.error.ts";
import { ApprovalStaleError } from "../../domain/errors/approval-stale.error.ts";
import { ApprovalsNotGrantedError } from "../../domain/errors/approvals-not-granted.error.ts";
import { PendingApprovalNotFoundError } from "../../domain/errors/pending-approval-not-found.error.ts";
import { Approval } from "../../domain/model/approval.ts";
import type { CheckApprovalGrantPort } from "../../ports/in/check-approval-grant.port.ts";
import type {
  DecideApprovalPort,
  DecidedApproval,
} from "../../ports/in/decide-approval.port.ts";
import type { ListApprovalsPort } from "../../ports/in/list-approvals.port.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import { CheckApprovalGrantQuery } from "../../queries/check-approval-grant/check-approval-grant.query.ts";
import { ListApprovalsQuery } from "../../queries/list-approvals/list-approvals.query.ts";
import type { DecideApprovalCommand } from "./decide-approval.command.ts";

export class DecideApprovalUseCase implements DecideApprovalPort {
  constructor(
    private readonly approvals: Pick<ApprovalRepository, "get" | "save">,
    private readonly findMessage: FindMessagePort,
    private readonly sendMessage: SendMessagePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly dismissStaleWaits: DismissStaleWaitsPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly events: Pick<EventPublisher, "publish">,
    private readonly checkApprovalGrant: CheckApprovalGrantPort,
    private readonly listApprovals: ListApprovalsPort,
  ) {}

  execute(command: DecideApprovalCommand): DecidedApproval {
    // `save` checks nothing: read, decide and save in one unit of work.
    const out = this.unitOfWork.run(() => this.decide(command));
    if ("stale" in out) {
      this.announceEndedThreads.execute(
        new AnnounceEndedThreadsCommand([out.stale]),
      );
      throw new ApprovalStaleError(command.id, out.stale.why);
    }
    const { approval, message } = out;
    this.events.publish({ type: "approval_decided", approval });
    this.events.publish({ type: "message_queued", message });
    return { approval, message };
  }

  /** An outside caller decides only with a grant, and only what it is shown (ADR 0093). */
  private checkOutside(caller: Caller, id: string): void {
    if (caller === "human") return;
    if (!this.checkApprovalGrant.execute(new CheckApprovalGrantQuery(caller))) {
      throw new ApprovalsNotGrantedError(caller);
    }
    const shown = this.listApprovals.execute(new ListApprovalsQuery(caller));
    if (!shown.some((a) => a.id === id)) {
      throw new PendingApprovalNotFoundError(id);
    }
  }

  private decide({ caller, id, approve, reason }: DecideApprovalCommand) {
    this.checkOutside(caller, id);
    const waiting = this.approvals.get(id);
    if (!waiting) throw new ApprovalNotFoundError(id);
    const stale =
      waiting.status === "pending"
        ? this.dismissStaleWaits.execute(
            new DismissStaleWaitsCommand(waiting.thread),
          )
        : null;
    // Returned, not thrown, so the dismissal commits.
    if (stale) return { stale };
    const at = new Date(this.clock.now()).toISOString();
    const approval = Approval.decide(
      waiting,
      approve,
      { by: caller, reason },
      at,
    );
    if (!approval) throw new ApprovalNotPendingError(id, waiting.status);
    this.approvals.save(approval);
    const trigger = this.findMessage.execute(
      new FindMessageQuery(approval.messageId),
    );
    const what = `${Approval.summarize(approval)} (request ${approval.id})`;
    const who = caller === "human" ? "" : ` by ${caller}`;
    const body = approve
      ? `Approved${who}: ${what}. Retry it now.`
      : `Rejected${who}: ${what}${reason ? `: ${reason}` : ""}. Do not retry it.`;
    const message = this.sendMessage.execute(
      new SendMessageCommand({
        thread: approval.thread,
        from: caller,
        to: approval.agent,
        kind: "reply",
        replyTo: approval.messageId,
        cause: approval.messageId,
        body,
        hops: trigger?.hops ?? 0,
      }),
    );
    return { approval, message };
  }
}
