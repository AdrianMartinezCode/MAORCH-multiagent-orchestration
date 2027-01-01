// The approval use cases (ADR 0206), built by hand over one store and event
// bus. What they ask of the tasks and of a thread's end comes from the message
// module, so this one is built after it.

import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SwiplActionKeyFactory } from "../adapters/out/swipl/swipl-action-key.factory.ts";
import { DecideApprovalUseCase } from "../core/approval/commands/decide-approval/decide-approval.use-case.ts";
import { GrantApprovalUseCase } from "../core/approval/commands/grant-approval/grant-approval.use-case.ts";
import { RequestApprovalUseCase } from "../core/approval/commands/request-approval/request-approval.use-case.ts";
import { SettleApprovalUseCase } from "../core/approval/commands/settle-approval/settle-approval.use-case.ts";
import type { ApprovalRepository } from "../core/approval/ports/out/approval.repository.ts";
import { CheckApprovalGrantUseCase } from "../core/approval/queries/check-approval-grant/check-approval-grant.use-case.ts";
import { ListApprovalsUseCase } from "../core/approval/queries/list-approvals/list-approvals.use-case.ts";
import { ListPendingApprovalsUseCase } from "../core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { ListRejectedApprovalsUseCase } from "../core/approval/queries/list-rejected-approvals/list-rejected-approvals.use-case.ts";
import type { ApprovalUseCases } from "../core/engine/entity-use-cases.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import type { ExternalCallerModule } from "./external-caller.module.ts";
import type { MessageModule } from "./message.module.ts";
import type { Reads } from "./reads.module.ts";

/** What is pending, for `readsModule`. */
export function approvalReadsModule(approvals: ApprovalRepository): {
  listPendingApprovals: ApprovalUseCases["listPending"];
} {
  return {
    listPendingApprovals: new ListPendingApprovalsUseCase(approvals),
  };
}

export function approvalModule({
  store,
  reads,
  events,
  clock,
  ids,
  message,
  externalCallers,
}: {
  /** From `readsModule`, over the same store. */
  reads: Pick<Reads, "listPendingApprovals">;
  store: { approvals: ApprovalRepository } & Pick<MessageQueue, "get"> &
    Transactional;
  /** From `externalCallerModule`, over the same store. */
  externalCallers: Pick<ExternalCallerModule, "find">;
  events: EventPublisher;
  clock: Clock;
  ids: IdGenerator;
  /** From `messageModule`, over the same store and bus. */
  message: MessageModule;
}): ApprovalUseCases {
  const { approvals } = store;
  const unitOfWork = new SqliteUnitOfWork(store);
  const actionKeys = new SwiplActionKeyFactory();
  const request = new RequestApprovalUseCase(approvals, ids, clock);
  const listPending = reads.listPendingApprovals;
  const checkGrant = new CheckApprovalGrantUseCase(externalCallers.find);
  const list = new ListApprovalsUseCase(
    listPending,
    message.checkThreadVisible,
    checkGrant,
  );
  return {
    actionKeys,
    listPending,
    settle: new SettleApprovalUseCase(
      approvals,
      unitOfWork,
      request,
      actionKeys,
      events,
    ),
    decide: new DecideApprovalUseCase(
      approvals,
      store,
      message.sendMessage,
      unitOfWork,
      message.dismissStaleWaits,
      message.announceEndedThreads,
      clock,
      events,
      checkGrant,
      list,
    ),
    grant: new GrantApprovalUseCase(approvals, request, clock),
    list,
    listRejected: new ListRejectedApprovalsUseCase(approvals),
    checkGrant,
  };
}
