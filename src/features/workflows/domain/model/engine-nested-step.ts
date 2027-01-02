// A `workflow` node: a run of its own, started with its attempt, whose end is
// the outcome of the node (semantics.md, "Nested workflows").
import type { Attempt } from "./attempt.ts";
import { budgetShares } from "./budget-shares.ts";
import { failed, finished } from "./engine-agent-step.ts";
import { itemSeen } from "./engine-items.ts";
import { PROMISED, shareOf } from "./engine-money.ts";
import { type EngineDraft, keyOf } from "./engine-plan.ts";
import type { Graph, GraphNode, WorkflowNode } from "./graph.ts";
import type { KnownParts } from "./graph-check-problem.ts";
import type { RunResult, RunValues, WorkflowRun } from "./run.ts";
import { inputsOf } from "./run-inputs.ts";
import { smallestLimit } from "./run-money.ts";
import { chooseAgents } from "./run-nodes.ts";
import { nestedParameters } from "./run-parameters.ts";
import { startRun } from "./run-start.ts";
import { startValues } from "./run-values.ts";
import type { ShapeVersionRef } from "./shape.ts";
import type { RunStatus } from "./stored-run.ts";

/** A shape that a node of the run nests, in the version fixed at the start. */
export type Nestable = {
  readonly shape: ShapeVersionRef;
  readonly graph: Graph;
  /** What the check of the values needs of the shapes it nests in turn. */
  readonly known: KnownParts["shapes"];
  /** Their fixed versions, by the names its own nodes give. */
  readonly versions: Readonly<Record<string, ShapeVersionRef>>;
};

/** A nested run that an attempt is carried out by. */
export type NestedSeen = {
  readonly status: RunStatus;
  readonly state: WorkflowRun;
  /** What was spent in it and below it, by now. */
  readonly costUsd: number;
  readonly budgetUsd?: number;
  /** Whether something in or below it goes on without the owner. */
  readonly goesOn: boolean;
  /** Whether something in or below it waits for the owner. */
  readonly waits: boolean;
  /** Whether some of that was not reminded of yet. */
  readonly unreminded: boolean;
};

export function isNestedStep(node: GraphNode): node is WorkflowNode {
  return node.kind === "workflow";
}

/** Starts the run of every `workflow` step that waits and gets its share. */
export function handOutNestedRuns(draft: EngineDraft): void {
  for (const attempt of draft.all()) {
    const node = draft.node(attempt.node);
    if (attempt.state !== "waiting" || !isNestedStep(node)) continue;
    // An item that waits for a free place is not due yet.
    if (draft.standing(attempt)?.state === "waiting") continue;
    handOut(draft, node, attempt);
  }
}

function handOut(
  draft: EngineDraft,
  node: WorkflowNode,
  attempt: Attempt,
): void {
  const share = shareOf(draft, attempt);
  if (!share) {
    if (attempt.reason !== PROMISED) {
      draft.put({ ...attempt, reason: PROMISED });
    }
    return;
  }
  const nestable = draft.view.nesting.shapes.get(node.shape);
  const refuse = (why: string) => {
    const error = `The nested run of \`${node.shape}\` cannot start: ${why}`;
    failed(draft, attempt, error, undefined, false);
  };
  if (!nestable) {
    refuse("its shape cannot be read.");
    return;
  }
  const item = itemSeen(draft.run, node, attempt);
  const given = nestedParameters(draft.run, node, item?.value);
  const { values, problems } = startValues(
    nestable.graph,
    given.values,
    nestable.known,
  );
  if (problems.length > 0) {
    refuse(problems.map((p) => p.problem).join(" "));
    return;
  }
  const budgetUsd = smallestLimit(share.usd, nestable.graph.limits?.budgetUsd);
  const { reason: _, ...rest } = attempt;
  const running: Attempt = {
    ...rest,
    state: "running",
    startedAt: new Date(draft.view.now).toISOString(),
  };
  draft.put(running);
  draft.promised.set(keyOf(running), budgetUsd ?? 0);
  // Of a list of agents, the first: `start-run` names none below the outer run.
  const { graph } = chooseAgents(nestable.graph, {});
  draft.send({
    kind: "nest",
    attempt: running,
    nestable,
    state: startRun(graph, values, given.data),
    ...(budgetUsd !== undefined && { budgetUsd }),
  });
}

/** The worst result first. */
const RESULTS: readonly RunResult[] = ["failed", "stopped", "success"];

/** The worst `end` the run reached, with the outputs it gave. */
function endOf(state: WorkflowRun) {
  const reached = state.ends.flatMap((id) => {
    const node = state.graph.nodes.find((n) => n.id === id);
    return node?.kind === "end" ? [node] : [];
  });
  const end = RESULTS.flatMap((r) => reached.filter((e) => e.result === r))[0];
  if (!end) return;
  const outputs: RunValues = Object.fromEntries(
    inputsOf(state, end).flatMap((input) => {
      if (!("entries" in input)) return [];
      const value = input.entries.at(-1)?.value;
      return value === undefined ? [] : [[input.name, value]];
    }),
  );
  return { name: end.name, outputs };
}

/** Why a nested run that reached no end is an error of its node. */
function noEndError(id: string, { state }: NestedSeen): string {
  const dropped = state.dropped.map((d) => `\`${d.at}\``).join(", ");
  const why = [
    ...(state.stopped === "owner" ? ["Its owner ended it."] : []),
    ...(dropped ? [`Not every branch arrived at ${dropped}.`] : []),
  ];
  return [
    `The nested run \`${id}\` stopped without reaching an end.`,
    ...why,
  ].join(" ");
}

/** What follows from how the nested run of a running attempt stands. */
export function collectNested(
  draft: EngineDraft,
  attempt: Attempt,
  id: string,
): void {
  const seen = draft.view.nesting.below.get(id);
  if (!seen || seen.status === "canceled") {
    const costUsd = seen?.costUsd ?? attempt.costUsd;
    draft.hold({ ...attempt, costUsd }, { kind: "canceled", nested: id });
    return;
  }
  const { costUsd } = seen;
  const costed =
    attempt.costUsd === costUsd ? attempt : { ...attempt, costUsd };
  if (seen.status === "open") {
    if (costed !== attempt) draft.put(costed);
    return;
  }
  const node = draft.node(attempt.node);
  const end = endOf(seen.state);
  if (!isNestedStep(node) || !end) {
    // What the owner ended, or what used up its money, is not tried again.
    const spent =
      seen.budgetUsd !== undefined &&
      budgetShares({
        budgetUsd: seen.budgetUsd,
        spentUsd: costUsd,
        promisedUsd: 0,
        waiting: [],
      }).ranOut;
    const mayRetry = !spent && seen.state.stopped !== "owner";
    failed(draft, costed, noEndError(id, seen), undefined, mayRetry);
    return;
  }
  if (!node.outcomes.includes(end.name)) {
    const error = `The nested run \`${id}\` reached the end \`${end.name}\`, which is no outcome of the step.`;
    failed(draft, costed, error, undefined, false);
    return;
  }
  const declared = new Set((node.outputs ?? []).map((o) => o.name));
  const outputs = Object.fromEntries(
    Object.entries(end.outputs).filter(([name]) => declared.has(name)),
  );
  finished(draft, { ...costed, outcome: end.name, outputs });
}
