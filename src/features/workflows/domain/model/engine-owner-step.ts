// A step of `$owner`: a message in the owner's own thread, ended with
// `finish_node`. No task, no gate, no cost of its own, no retry and no timeout
// (semantics.md, "Nodes of the owner").
import type { Attempt } from "./attempt.ts";
import { briefOf } from "./engine-agent-step.ts";
import type { EngineDraft } from "./engine-plan.ts";
import { type AgentNode, type GraphNode, OWNER } from "./graph.ts";
import { ownerStepBrief } from "./node-brief.ts";

export function isOwnerStep(node: GraphNode): node is AgentNode {
  return node.kind === "agent" && node.agent === OWNER;
}

/**
 * Sends the brief of each step that waits. They share one context, so one of
 * them runs at a time in the whole task, over all its runs and their levels;
 * the next is sent when it ends.
 */
export function handOutOwnerSteps(draft: EngineDraft): void {
  for (const attempt of draft.all()) {
    const node = draft.node(attempt.node);
    if (attempt.state !== "waiting" || !isOwnerStep(node)) continue;
    if (draft.standing(attempt)?.state === "waiting") continue;
    const own = runningOwnerStep(draft.all(), draft.run.graph.nodes);
    const other = draft.view.wait.otherStep;
    if (own || other) {
      const reason = own
        ? `after your step \`${own.node}\``
        : `after your step \`${other?.step}\` of run \`${other?.run}\``;
      if (attempt.reason !== reason) draft.put({ ...attempt, reason });
      continue;
    }
    const { reason: _, ...rest } = attempt;
    const running: Attempt = {
      ...rest,
      state: "running",
      startedAt: new Date(draft.view.now).toISOString(),
    };
    draft.put(running);
    draft.send({
      kind: "step",
      attempt: running,
      body: ownerStepBrief(
        draft.view.run.id,
        briefOf(draft.view, node, running, draft.run),
        draft.view.nesting.above?.outer,
      ),
    });
  }
}

/** The step of the owner that runs among the attempts of one run. */
export function runningOwnerStep(
  attempts: readonly Attempt[],
  nodes: readonly GraphNode[],
): Attempt | undefined {
  return attempts.find((a) => {
    const node = nodes.find((n) => n.id === a.node);
    return a.state === "running" && node !== undefined && isOwnerStep(node);
  });
}
