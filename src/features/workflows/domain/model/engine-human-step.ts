// A step of `human`: a quiet question, asked of the caller of the owner's task
// or of the human, and read at a later tick (w4-engine.md, "Nodes of the
// owner, and of people"). No gate, no task, no money, no retry and no timeout.
import type { Attempt } from "./attempt.ts";
import { finished } from "./engine-agent-step.ts";
import type { UsedUpLimit } from "./engine-limits.ts";
import type { EngineDraft } from "./engine-plan.ts";
import type { GraphNode, HumanNode } from "./graph.ts";
import { humanQuestion, readAnswer } from "./human-question.ts";
import { inputsOf, instructionsOf } from "./run-inputs.ts";

export function isHumanStep(node: GraphNode): node is HumanNode {
  return node.kind === "human";
}

/** What follows from how the question of a running attempt stands. */
export function collectQuestion(draft: EngineDraft, attempt: Attempt): void {
  const node = draft.node(attempt.node);
  const seen = attempt.by && draft.view.questions.get(attempt.by.id);
  if (!isHumanStep(node) || !seen || seen.status === "open") return;
  if (seen.status === "dismissed") {
    draft.hold(attempt, { kind: "dismissed" });
    return;
  }
  const { answer } = seen;
  const multiple = node.multiple === true;
  const reading = readAnswer(node.outcomes, multiple, answer);
  if (reading.kind === "unclear") {
    // What the person wrote is the step's `text`, whatever the owner takes.
    const written = { ...attempt, outputs: { text: answer } };
    draft.hold(written, { kind: "unclear-answer", answer });
    return;
  }
  const { outcome, text, choices } = reading;
  const outputs = { text, ...(multiple && { choices: [...choices] }) };
  finished(draft, { ...attempt, outcome, outputs });
}

/**
 * Whether an answer could still be followed once the money is used up: by an
 * end of the run, or by another question that could.
 */
export function mayBeAsked(
  draft: EngineDraft,
  node: HumanNode,
  out: UsedUpLimit | undefined,
): boolean {
  if (out !== "budget") return out === undefined;
  const { edges } = draft.run.graph;
  const seen = new Set<string>();
  const leads = (id: string): boolean => {
    seen.add(id);
    return edges.some((edge) => {
      if (edge.from !== id || seen.has(edge.to)) return false;
      const next = draft.run.graph.nodes.find((n) => n.id === edge.to);
      if (next?.kind === "end") return true;
      return next?.kind === "human" && leads(next.id);
    });
  };
  return leads(node.id);
}

/** Why no question can be asked now: one at a time, in a run and in a task. */
function blocked(
  draft: EngineDraft,
  to: "human" | "caller",
): string | undefined {
  const { wait, owner } = draft.view;
  const here = draft
    .all()
    .find((a) => a.state === "running" && isHumanStep(draft.node(a.node)));
  if (here) return `after the question of step \`${here.node}\``;
  const other = wait.otherQuestion;
  if (other) {
    return `after the question of step \`${other.step}\` of run \`${other.run}\``;
  }
  if (wait.ownAsk) return "until your own question is answered";
  if (to === "caller" && owner?.state !== "working") {
    return "until your task is working";
  }
  return undefined;
}

/** Asks the question of the next step that waits for one. */
export function handOutHumanSteps(
  draft: EngineDraft,
  out: UsedUpLimit | undefined,
): void {
  const usual = draft.view.wait.askCaller ? "caller" : "human";
  for (const attempt of draft.all()) {
    const node = draft.node(attempt.node);
    if (attempt.state !== "waiting" || !isHumanStep(node)) continue;
    if (!mayBeAsked(draft, node, out)) continue;
    const to = node.asks === "human" ? "human" : usual;
    const why = blocked(draft, to);
    if (why) {
      if (attempt.reason !== why) draft.put({ ...attempt, reason: why });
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
      kind: "ask",
      attempt: running,
      to,
      question: questionOf(draft, node, attempt.execution, to),
    });
  }
}

function questionOf(
  draft: EngineDraft,
  node: HumanNode,
  round: number,
  to: "human" | "caller",
) {
  const state = draft.run;
  return humanQuestion(
    {
      workflow: draft.view.workflow,
      run: draft.view.run.id,
      ...(draft.view.nesting.above && {
        outer: draft.view.nesting.above.outer,
      }),
      step: node.id,
      // Also tells the question of a later round from the one before.
      round,
      text: instructionsOf(state, node),
      inputs: inputsOf(state, node),
      documents: (state.graph.documents ?? []).filter((d) =>
        node.documents?.includes(d.name),
      ),
      options: node.outcomes,
      multiple: node.multiple === true,
    },
    to,
  );
}
