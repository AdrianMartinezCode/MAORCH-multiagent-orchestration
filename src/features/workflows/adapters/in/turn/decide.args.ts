// `decide`: what the owner of a run does with a step held for it. Running again
// a step that the gate asked about asks the human, as `start` does.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { DecideNodeCommand } from "../../../commands/decide-node/decide-node.command.ts";
import type {
  Decided,
  StepDecision,
} from "../../../domain/model/engine-decide.ts";
import { drawn, textsInFull, writerOf } from "./actor.args.ts";
import type { Checked, Values, Verb } from "./verb.args.ts";

const DECISIONS = ["take", "again", "skip", "end", "fail"];

function decide(
  values: Values,
  ctx: ChainContext,
  options: { approved?: boolean; dryRun?: boolean },
): Decided {
  const { actor, task } = writerOf(ctx, "decide");
  const { run, node, item, decision, on, outputs } = values;
  return ctx.features.runs.decideNode.execute(
    new DecideNodeCommand(
      { agent: actor.agent, task: task as string },
      run as string,
      node as string,
      {
        kind: decision,
        ...(on !== undefined && { on }),
        ...(outputs !== undefined && { outputs }),
      } as StepDecision,
      { ...(item !== undefined && { item }), ...options },
    ),
  );
}

const step = ({ node, item }: Values) =>
  item === undefined ? `\`${node}\`` : `item ${item} of \`${node}\``;

const WOKEN = "Now end your turn: you are woken when something needs you.";

/** What follows each decision, in a line or two. */
function next(values: Values): string {
  const of = step(values);
  switch (values.decision) {
    case "take":
      return `Decided: the run goes on from ${of} by \`${values.on}\`.`;
    case "again":
      return `Decided: ${of} runs again.`;
    case "skip":
      return `Decided: ${of} is skipped and the run goes on after it.`;
    case "fail":
      return `Decided: ${of} counts as failed.`;
    default:
      return `Decided: the run ends at ${of}.`;
  }
}

function approvalOf(
  values: Values,
  answer: Extract<Decided, { kind: "needs-approval" }>,
): Checked {
  const graph = answer.graph as { nodes: readonly { id: string }[] };
  const own = { nodes: graph.nodes.filter((n) => n.id === values.node) };
  return {
    reach: "approval",
    // The graph as it is now: a revised one asks again.
    content: { ...values, graph },
    shown: {
      run: values.run,
      step: values.node,
      why: answer.reason || answer.rule,
      graph: drawn(graph),
    },
    whole: { texts: textsInFull({ ...graph, ...own }) },
  };
}

export const DECIDE: Verb = {
  name: "decide",
  fields: {
    run: {
      type: "text",
      description: "status, revise, decide, cancel: the run's id",
      required: true,
    },
    node: {
      type: "text",
      description: "status, decide: the id of the step",
      required: true,
    },
    item: {
      type: "count",
      description:
        "status, decide: which item of a `for_each` step, 1 for the first",
    },
    decision: {
      type: "text",
      description:
        "decide: take an edge, run the step again, skip it, end the run, or fail one item",
      required: true,
    },
    on: { type: "text", description: "decide take: the outcome to go on by" },
    outputs: {
      type: "object",
      description: "decide take: outputs for a step that returned none",
    },
  },
  problems({ decision, on, outputs }) {
    if (!DECISIONS.includes(decision as string)) {
      return [`\`decision\` must be one of: ${DECISIONS.join(", ")}.`];
    }
    if (decision === "take") {
      return on === undefined ? ["`take` needs `on`."] : [];
    }
    return [
      ...(on === undefined ? [] : ["`on` goes only with `take`."]),
      ...(outputs === undefined ? [] : ["`outputs` goes only with `take`."]),
    ];
  },
  prepare(values, ctx) {
    const answer = decide(values, ctx, { dryRun: true });
    if (answer.kind === "refused") {
      return { error: answer.problems.join("\n") };
    }
    return answer.kind === "needs-approval"
      ? approvalOf(values, answer)
      : { reach: "ephemeral" };
  },
  run(values, ctx, reach) {
    const answer = decide(values, ctx, { approved: reach === "approval" });
    if (answer.kind === "refused") return answer.problems.join("\n");
    if (answer.kind === "needs-approval") {
      return "Not decided: since it was checked it needs an approval. Call `decide` again with the same arguments.";
    }
    return `${next(values)} ${WOKEN}`;
  },
};
