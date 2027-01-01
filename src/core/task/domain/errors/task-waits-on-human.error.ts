import type { Caller } from "../../../shared/caller.ts";
import { DomainError } from "../../../shared/domain.error.ts";
import { isExternal } from "../../../shared/external-name.ts";

/**
 * A reply to a task that waits on a question or an approval, which only the
 * human answers (ADR 0144). An outside caller is told how to relay the answer.
 */
export class TaskWaitsOnHumanError extends DomainError {
  readonly kind = "invalid";

  constructor(
    taskId: string,
    wait: { kind: "question" | "approval"; id: string },
    actor: Caller,
  ) {
    const { kind, id } = wait;
    const relay = isExternal(actor)
      ? `; relay your human's own answer with answer_question ${id}, which they confirm on the page unless they trust this session's relays`
      : "";
    super(
      kind === "question"
        ? `task ${taskId} waits on a human question (${id}); only the human can answer it, on the page or with \`pnpm cli answer ${id} <option>\`${relay}`
        : `task ${taskId} waits on an approval (${id}); only the human decides it, on the page or with \`pnpm cli approve ${id}\``,
    );
  }
}
