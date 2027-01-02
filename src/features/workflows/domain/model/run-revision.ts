// Whether a new graph may replace the one of a run, and the run with it
// (docs/plan/workflow-graphs/semantics.md, "Revising"). What the new graph must
// keep is in `run-revision-graph.ts`.

import { GRAPH_CAPS, type Graph, type GraphValue } from "./graph.ts";
import { checkGraph } from "./graph-check.ts";
import {
  atParameter,
  type GraphProblem,
  type KnownParts,
} from "./graph-check-problem.ts";
import {
  fits,
  isOneOf,
  parameterOf,
  tooShort,
} from "./graph-check-values.ts";
import { forwardReach } from "./graph-paths.ts";
import {
  activeExecutions,
  joinsAll,
  leadsTo,
  type Mark,
  type RunValues,
  type WorkflowRun,
} from "./run.ts";
import { edgesKept } from "./run-edges.ts";
import { isOver } from "./run-result.ts";
import { keptProblems, raisedProblems } from "./run-revision-graph.ts";
import { cutProblems } from "./run-revision-joins.ts";

export type Revision = {
  /** An agent cannot raise a limit; the human can. */
  readonly by: "agent" | "human";
  readonly reason: string;
  readonly known: KnownParts;
  /** For parameters of the new graph that the run has no value for. */
  readonly values?: RunValues;
};

export type Revised =
  | { readonly run: WorkflowRun }
  | { readonly problems: readonly GraphProblem[] };

function runProblems(
  run: WorkflowRun,
  reason: string,
): readonly GraphProblem[] {
  const problems: string[] = [];
  if (reason.trim() === "") {
    problems.push("A revision needs a reason; say why the graph changes.");
  }
  if (run.revision >= GRAPH_CAPS.revisions) {
    problems.push(
      `The run has had ${GRAPH_CAPS.revisions} revisions, which is the most; let it finish as it is.`,
    );
  }
  if (isOver(run)) {
    problems.push("The run is over and cannot be revised; start a new one.");
  }
  return problems.map((problem) => ({ at: "graph", problem }));
}

/** A parameter may be named like a property that every object has. */
function ownValue(values: RunValues, name: string): GraphValue | undefined {
  return Object.hasOwn(values, name) ? values[name] : undefined;
}

/** Why a value that the run has, or is given, does not suit its parameter. */
function valueProblems(
  run: WorkflowRun,
  graph: Graph,
  values: RunValues,
): readonly GraphProblem[] {
  const problems: GraphProblem[] = [];
  const add = (name: string, problem: string) =>
    problems.push({ at: atParameter(name), problem });
  const allows = (allowed: readonly GraphValue[] | undefined, v: GraphValue) =>
    !allowed || isOneOf(v, allowed);

  for (const { name, type, allowed, required, ...rest } of graph.parameters ??
    []) {
    const old = parameterOf(run.graph, name);
    const held = ownValue(run.parameters, name);
    const given = ownValue(values, name);
    if (held !== undefined) {
      if ((old && old.type !== type) || !fits(held, type)) {
        add(
          name,
          `The run has a value for this parameter, so its type cannot become ${type}; add a parameter with another name.`,
        );
      } else if (!allows(allowed, held)) {
        add(
          name,
          `The run's value ${JSON.stringify(held)} is not among \`allowed\`; keep it there.`,
        );
      } else if (tooShort(held, rest.minItems)) {
        add(
          name,
          `The run's value has fewer items than \`min_items\` (${rest.minItems}); lower it.`,
        );
      }
    } else if (given !== undefined) {
      if (!fits(given, type)) {
        add(name, `The value given is not of type ${type}.`);
      } else if (!allows(allowed, given)) {
        add(name, "The value given is not among `allowed`; use one of them.");
      } else if (tooShort(given, rest.minItems)) {
        add(
          name,
          `The value given has fewer items than \`min_items\` (${rest.minItems}); give more.`,
        );
      }
    } else if (required && !old?.required && rest.default === undefined) {
      add(
        name,
        "This required parameter has no value in the run; give it a `default` or a value, or make it optional.",
      );
    }
  }
  for (const name of Object.keys(values)) {
    if (ownValue(run.parameters, name) !== undefined) {
      add(
        name,
        "The run has a value for this parameter already; leave the new one out.",
      );
    } else if (!parameterOf(graph, name)) {
      add(
        name,
        "A value was given, and the graph has no such parameter; declare it or leave the value out.",
      );
    }
  }
  return problems;
}

/**
 * Whether work that an edge of `from` carries, and that `graph` leads to `at`,
 * is still on the way: it is followed through the edges taken since, to a node
 * that runs or has an arrival. The edge into `via` is the one whose work was
 * lost.
 */
function stillComes(
  run: WorkflowRun,
  graph: Graph,
  { at, from, via }: Mark,
): boolean {
  const lastRun = (node: string) =>
    run.executions.findLastIndex((e) => e.node === node);
  const since = lastRun(from);
  const working = new Set([
    ...activeExecutions(run).map((e) => e.node),
    ...run.arrivals.map((a) => a.to),
  ]);
  const ways = new Set(
    edgesKept(run, from, via)
      .filter((e) => leadsTo(graph, e.to, at))
      .map((e) => e.to),
  );
  // A set is walked in insertion order, additions included.
  for (const node of ways) {
    if (working.has(node) && leadsTo(graph, node, at)) return true;
    // One that has not run since `from` did cannot have passed its work on.
    if (lastRun(node) <= since) continue;
    for (const e of edgesKept(run, node)) ways.add(e.to);
  }
  return false;
}

/**
 * A mark stays while its first node still leads to the second, but not at a join
 * that did not exist when the branch turned away, nor when an edge that the first
 * node took now leads there with its work still to come. The mark a drop made at
 * its own join never counts against it and records the lost edge, so it stays.
 */
function keptMarks(run: WorkflowRun, graph: Graph): readonly Mark[] {
  return run.marks.filter((mark) => {
    const { at, from, via } = mark;
    if (!forwardReach(graph, from).has(at)) return false;
    if (via === at) return true;
    if (joinsAll(graph, at) && !joinsAll(run.graph, at)) return false;
    return !stillComes(run, graph, mark);
  });
}

/** What a parameter of `graph` takes when the run has no value for it. */
function defaultsOf(graph: Graph): RunValues {
  return Object.fromEntries(
    (graph.parameters ?? []).flatMap((p) =>
      p.default === undefined ? [] : [[p.name, p.default] as const],
    ),
  );
}

/**
 * The run on `graph`, or every reason it cannot have it. Nothing starts: the
 * caller calls `startDue` afterwards.
 */
export function reviseRun(
  run: WorkflowRun,
  graph: Graph,
  { by, reason, known, values = {} }: Revision,
): Revised {
  const problems = [
    ...runProblems(run, reason),
    ...checkGraph(graph, known),
    ...keptProblems(run, graph),
    ...cutProblems(run, graph),
    ...(by === "agent" ? raisedProblems(run.graph, graph) : []),
    ...valueProblems(run, graph, values),
  ];
  if (problems.length > 0) return { problems };
  return {
    run: {
      ...run,
      graph,
      parameters: {
        ...defaultsOf(graph),
        ...run.parameters,
        ...values,
      },
      revision: run.revision + 1,
      marks: keptMarks(run, graph),
    },
  };
}
