// `revise`: checked with nothing stored before the gate. A revision that needs
// an approval shows the human what changes, and reaches the rules as such.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { ReviseRunCommand } from "../../../commands/revise-run/revise-run.command.ts";
import type {
  ReviseAnswer,
  RevisionSeen,
  ShownGraph,
} from "../../../domain/model/run-request.ts";
import { drawn, lines, textBlocks, writerOf } from "./actor.args.ts";
import type { Checked, Values, Verb } from "./verb.args.ts";

function revise(
  values: Values,
  ctx: ChainContext,
  { approved = false, dryRun = false },
): Promise<ReviseAnswer> {
  const { actor, task } = writerOf(ctx, "revise");
  const { run, graph, parameters, budget_usd, reason } = values;
  return ctx.features.runs.revise.execute(
    new ReviseRunCommand(
      { agent: actor.agent, task: task as string, project: actor.project },
      run as string,
      {
        ...(graph && { graph }),
        ...(parameters && {
          parameters: parameters as NonNullable<
            ReviseRunCommand["change"]["parameters"]
          >,
        }),
        ...(budget_usd !== undefined && { budgetUsd: budget_usd }),
        reason: reason as string,
      },
      approved,
      dryRun,
    ),
  );
}

type Item = { readonly [field: string]: unknown };
type Parts = {
  readonly nodes: readonly (Item & { readonly id: string })[];
  readonly edges: readonly Item[];
  readonly parameters?: readonly Item[];
  readonly documents?: readonly Item[];
};

const fields = (item: Item, ...not: string[]): [string, string][] =>
  Object.entries(item)
    .filter(([key]) => !not.includes(key))
    .map(([key, value]) => [key, JSON.stringify(value)]);

const told = (item: Item, ...not: string[]): string =>
  fields(item, ...not)
    .map(([key, value]) => `, ${key} ${value}`)
    .join("");

/**
 * All that a graph says but its long texts, one fact a line: the lines of the
 * graph as drawn leave some fields out, and a change of one must be seen.
 */
function facts(graph: Readonly<Record<string, unknown>>): string[] {
  const { nodes, edges, parameters, documents, ...rest } =
    graph as unknown as Parts & Item;
  return [
    ...fields(rest).map(([key, value]) => `${key}: ${value}`),
    ...(parameters ?? []).map((p) => `parameter ${p.name}${told(p, "name")}`),
    ...nodes.flatMap((node) =>
      fields(node, "id", "instructions", "acceptance").map(
        ([key, value]) => `step ${node.id}: ${key} ${value}`,
      ),
    ),
    ...edges.map(
      (e) =>
        `edge ${e.from} -> ${e.to} on ${e.on}${told(e, "from", "to", "on")}`,
    ),
    ...(documents ?? []).map((d) => `document ${d.name}`),
  ];
}

const without = <T>(all: readonly T[], others: readonly T[]): T[] => {
  const had = new Set(others);
  return all.filter((one) => !had.has(one));
};

function graphChanges(before: ShownGraph, after: ShownGraph): string {
  const old = facts(before.graph);
  const made = facts(after.graph);
  const known = new Set(before.nested.map((n) => `${n.id} ${n.version}`));
  const changes = [
    ...without(old, made).map((line) => `- ${line}`),
    ...without(made, old).map((line) => `+ ${line}`),
    ...after.nested
      .filter((n) => !known.has(`${n.id} ${n.version}`))
      .map((n) => `+ shape ${n.key}:\n${drawn(n.graph)}`),
  ];
  return changes.join("\n") || "none";
}

/** Every text that the run did not have, whole. */
function newTexts(before: ShownGraph, after: ShownGraph): string[] {
  const texts = ({ graph, nested }: ShownGraph) => [
    ...textBlocks(graph),
    ...nested.flatMap((n) =>
      textBlocks(n.graph).map(([head, ...rest]) => [
        `shape ${n.key}, ${head}`,
        ...rest,
      ]),
    ),
  ];
  const had = new Set(texts(before).map((b) => b.join("\n")));
  return texts(after)
    .filter((b) => !had.has(b.join("\n")))
    .flat();
}

const usd = (amount: number | undefined): string =>
  amount === undefined ? "no budget of its own" : `$${amount.toFixed(2)}`;

function approvalOf(
  values: Values,
  why: string,
  { title, revision, budgetUsd, before, after }: RevisionSeen,
): Checked {
  return {
    reach: "approval",
    // A run revised meanwhile, or another version of a nested shape, asks again.
    content: {
      ...values,
      revision,
      nested: after.nested.map((n) => [n.id, n.version]),
    },
    shown: {
      workflow: title,
      run: values.run,
      why,
      reason: values.reason,
      budget: `before ${usd(budgetUsd.before)}, after ${usd(budgetUsd.after)}`,
      ...(values.parameters && { parameters: values.parameters }),
      graph_changes: graphChanges(before, after),
    },
    whole: { texts: newTexts(before, after) },
  };
}

/** The ids of the steps that a revision adds, removes and changes. */
function steps({ before, after }: RevisionSeen): string[] {
  const of = ({ graph }: ShownGraph) => {
    const { nodes, edges } = graph as unknown as Parts;
    return new Map(
      nodes.map((node) => [
        node.id,
        JSON.stringify([node, edges.filter((e) => e.from === node.id)]),
      ]),
    );
  };
  const old = of(before);
  const made = of(after);
  const named = (what: string, ids: string[]) =>
    ids.length === 0
      ? []
      : [`${what}: ${ids.map((id) => `\`${id}\``).join(", ")}`];
  return [
    ...named(
      "added",
      [...made.keys()].filter((id) => !old.has(id)),
    ),
    ...named(
      "removed",
      [...old.keys()].filter((id) => !made.has(id)),
    ),
    ...named(
      "changed",
      [...made.keys()].filter(
        (id) => old.has(id) && old.get(id) !== made.get(id),
      ),
    ),
  ];
}

function done(values: Values, seen: RevisionSeen): string {
  const { before, after } = seen.budgetUsd;
  const changed = [
    ...steps(seen),
    ...(before === after ? [] : [`budget ${usd(before)} -> ${usd(after)}`]),
    ...(values.parameters
      ? [`values given: ${Object.keys(values.parameters).join(", ")}`]
      : []),
  ];
  return `Revised the run \`${values.run}\`. ${changed.join("; ") || "No step changed"}.\nEnd your turn. You are woken when something needs you, and at the end.`;
}

const CHANGES = ["graph", "parameters", "budget_usd"] as const;

export const REVISE: Verb = {
  name: "revise",
  fields: {
    // Said once, by `decide`, `check`, `start` and `cancel`.
    run: { type: "text", description: "", required: true },
    graph: { type: "graph", description: "" },
    parameters: { type: "object", description: "" },
    budget_usd: { type: "amount", description: "" },
    reason: { type: "text", description: "", required: true },
  },
  problems(values) {
    return CHANGES.some((field) => values[field] !== undefined)
      ? []
      : [
          `\`revise\` needs at least one of ${CHANGES.map((f) => `\`${f}\``).join(", ")}.`,
        ];
  },
  async prepare(values, ctx) {
    const answer = await revise(values, ctx, { dryRun: true });
    if (answer.kind === "refused") return { error: lines(answer.problems) };
    return answer.kind === "approval"
      ? approvalOf(values, answer.reason, answer.seen)
      : { reach: "ephemeral" };
  },
  async run(values, ctx, reach) {
    // The gate let a revision that needs an approval through: it was granted.
    const answer = await revise(values, ctx, {
      approved: reach === "approval",
    });
    if (answer.kind === "refused") return lines(answer.problems);
    if (answer.kind !== "revised") {
      return "Not revised: since it was checked it needs an approval. Call `revise` again with the same arguments.";
    }
    return done(values, answer.seen);
  },
};
