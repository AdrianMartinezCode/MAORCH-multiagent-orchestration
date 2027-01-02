// What of a run waits for its owner: the one reminder, and the end of a run
// whose owner stays quiet (w4-engine.md, "Reminder").
import type { Attempt } from "./attempt.ts";
import { USED } from "./engine-limits.ts";
import { isOwnerStep } from "./engine-owner-step.ts";
import type { EngineDraft, TaskSeen } from "./engine-plan.ts";
import type { GraphNode } from "./graph.ts";
import { ownerReminder, type Waiting } from "./owner-messages.ts";

type Asked = Pick<TaskSeen, "state" | "question">;

export const asksOwner = (task: Asked | undefined): boolean =>
  task?.state === "input-required" && task.question !== undefined;

function waitingFor(draft: EngineDraft, attempt: Attempt): Waiting | undefined {
  const step = attempt.node;
  const { item } = attempt;
  const of = { step, ...(item !== undefined && { item: item + 1 }) };
  if (attempt.state === "held") return { kind: "decision", ...of };
  if (attempt.state !== "running") return;
  if (isOwnerStep(draft.node(step))) return { kind: "step", ...of };
  if (attempt.by?.kind !== "task") return;
  const { id } = attempt.by;
  return asksOwner(draft.view.tasks.get(id))
    ? { kind: "answer", ...of, task: id }
    : undefined;
}

/**
 * Whether something goes on without the owner: a task that does not ask it, or
 * a step that can still be handed out. A step of the owner that waits is held
 * back by the owner itself, or by a limit. While a step `asked` the owner, its
 * open task may be what keeps a refused one waiting, in any run of the task.
 */
export function workGoesOn(
  attempts: readonly Attempt[],
  tasks: ReadonlyMap<string, Asked>,
  nodes: readonly GraphNode[],
  asked: boolean,
): boolean {
  return attempts.some((a) => {
    if (a.state === "waiting") {
      const node = nodes.find((n) => n.id === a.node);
      const usedUp = Object.values(USED).includes(a.reason ?? "");
      const blocked = asked && a.reason !== undefined;
      return !!node && !isOwnerStep(node) && !usedUp && !blocked;
    }
    if (a.state !== "running" || a.by?.kind !== "task") return false;
    return !asksOwner(tasks.get(a.by.id));
  });
}

/**
 * Reminds the quiet owner once of all that waits for it. When it is quiet
 * again with nothing new, answers that the run is to end.
 */
export function remind(draft: EngineDraft): "give-up" | undefined {
  const { wait, tasks } = draft.view;
  if (!wait.quiet || draft.speaks()) return;
  const attempts = draft.all();
  if (workGoesOn(attempts, tasks, draft.run.graph.nodes, wait.asked)) return;
  const waiting = attempts.flatMap((attempt) => {
    const what = waitingFor(draft, attempt);
    return what ? [{ attempt, what }] : [];
  });
  if (waiting.length === 0) return;
  if (waiting.every(({ attempt }) => attempt.ownerReminded)) {
    // The owner is woken by the other run, so this one is not ended yet.
    return wait.othersWork ? undefined : "give-up";
  }
  for (const { attempt } of waiting) {
    draft.put({ ...attempt, ownerReminded: true });
  }
  draft.tell(
    ownerReminder(
      draft.ref(),
      waiting.map(({ what }) => what),
    ),
  );
}
