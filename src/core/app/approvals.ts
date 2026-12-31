// What callers do with a gate decision that involves approvals (ADR 0037),
// and how the human's decision reaches the agent. Shared by native turns,
// agentbus, the /gate hook, the API and the CLI.

import type { EventPublisher } from "../../ports/events.ts";
import type { GateInput } from "../../ports/gate.ts";
import type { MessageQueue } from "../../ports/store/queue.ts";
import type { Repositories, Transactional } from "../../ports/store/store.ts";
import { Approval, type Audited } from "../approval/domain/model/approval.ts";
import type { Caller } from "../domain/caller.ts";
import { describeDecision } from "../domain/gate.ts";
import type { Envelope, GateResult } from "../domain/types.ts";
import { APPROVED_RULE } from "../gate/domain/model/approved-rule.ts";
import { AnnounceEndedThreadsCommand } from "../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { DismissStaleWaitsCommand } from "../message/commands/dismiss-stale-waits/dismiss-stale-waits.command.ts";
import type { AnnounceEndedThreadsPort } from "../message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../message/ports/in/dismiss-stale-waits.port.ts";

export { APPROVED_RULE };
export const summarize = Approval.summarize;

export const staleApproval = (id: string, why: string) =>
  `approval ${id} belongs to an ended task (${why}); dismissed`;

/** What deciding an approval writes to: the approval, and the wake-up message. */
export type ApprovalPorts = Pick<MessageQueue, "get" | "enqueue"> &
  Transactional &
  Pick<Repositories, "approvals" | "questions" | "tasks">;

export type ApprovalDeps = { store: ApprovalPorts; events?: EventPublisher };

/** Deciding also dismisses what an ended task left waiting (ADR 0093). */
export type DecideDeps = ApprovalDeps & {
  tasks: {
    dismissStaleWaits: DismissStaleWaitsPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
  };
};

/**
 * What a grant matches (ADR 0037): the agent and the action list. It is built
 * from the action's Prolog term, so `main/` injects the adapter's function.
 */
export type ActionKey = (input: GateInput) => string;

/** What `settle` needs: the stores and the key of the action it settles. */
export type SettleDeps = ApprovalDeps & { actionKey: ActionKey };

export type Settled = {
  /** The decision to record and act on; a lost grant turns back into `ask`. */
  result: GateResult;
  /** What the agent is told when the action does not run. */
  text: string;
};

/**
 * After the gate decided: use the grant behind an `approved/0`, or record the
 * request behind an `ask`. Synchronous, so no other call can use the same grant.
 */
export function settle(
  deps: SettleDeps,
  input: GateInput,
  result: GateResult,
  ctx: Audited & { trigger: Envelope },
): Settled {
  const { store } = deps;
  const key = deps.actionKey(input);
  let current = result;
  if (current.rule === APPROVED_RULE) {
    const grant = store.approvals.grantFor(input.agent, key);
    // Another call used it between the gate's answer and now: ask again.
    if (!grant || !store.approvals.use(grant.id)) {
      current = { decision: "ask", rule: APPROVED_RULE };
    }
  }
  if (current.decision !== "ask") {
    return { result: current, text: describeDecision(current) };
  }
  const { approval, created } = store.approvals.request({
    agent: input.agent,
    thread: ctx.trigger.thread,
    messageId: ctx.trigger.id,
    action: ctx.action,
    args: ctx.args,
    key,
    rule: current.rule,
  });
  if (created) deps.events?.emit({ type: "approval_requested", approval });
  return {
    result: current,
    text: `needs approval (request ${approval.id}); end your turn, you will get a message when it is decided`,
  };
}

/**
 * The human, or an outside caller they granted (ADR 0093), approves or
 * rejects: the status changes and the agent gets a message in the same
 * thread, in one transaction. Throws when the approval does not exist, is not
 * pending, or belongs to an ended task (it is dismissed then).
 */
export function decideApproval(
  deps: DecideDeps,
  id: string,
  approve: boolean,
  reason?: string,
  by: Caller = "human",
): { approval: Approval; message: Envelope } {
  const { store } = deps;
  const out = store.transaction(() => {
    const waiting = store.approvals.get(id);
    const stale =
      waiting?.status === "pending"
        ? deps.tasks.dismissStaleWaits.execute(
            new DismissStaleWaitsCommand(waiting.thread),
          )
        : null;
    // Returned, not thrown, so the dismissal commits.
    if (stale) return { stale };
    const approval = store.approvals.decide(id, approve, reason, by);
    const trigger = store.get(approval.messageId);
    const what = `${summarize(approval)} (request ${approval.id})`;
    const who = by === "human" ? "" : ` by ${by}`;
    const body = approve
      ? `Approved${who}: ${what}. Retry it now.`
      : `Rejected${who}: ${what}${reason ? `: ${reason}` : ""}. Do not retry it.`;
    const message = store.enqueue({
      thread: approval.thread,
      from: by,
      to: approval.agent,
      kind: "reply",
      replyTo: approval.messageId,
      cause: approval.messageId,
      body,
      hops: trigger?.hops ?? 0,
    });
    return { approval, message };
  });
  if ("stale" in out) {
    deps.tasks.announceEndedThreads.execute(
      new AnnounceEndedThreadsCommand([out.stale]),
    );
    throw new Error(staleApproval(id, out.stale.why));
  }
  const { approval, message } = out;
  deps.events?.emit({ type: "approval_decided", approval });
  deps.events?.emit({ type: "message_queued", message });
  return { approval, message };
}
