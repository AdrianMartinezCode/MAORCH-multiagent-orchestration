// The values a run is started with, against the parameters of its graph: the
// same for a run that is started and for one that is nested.

import type { Graph, GraphParameter, GraphValue } from "./graph.ts";
import { effortParameters } from "./graph-check-nested.ts";
import {
  atParameter,
  type GraphProblem,
  type KnownParts,
} from "./graph-check-problem.ts";
import {
  EFFORT_LIST,
  fits,
  isEffort,
  isOneOf,
  parameterOf,
  tooShort,
} from "./graph-check-values.ts";
import type { RunValues } from "./run.ts";

export type StartValues = {
  /** The declared parameters that have a value, given or by default. */
  readonly values: RunValues;
  /** Every problem at once: a run starts only when there is none. */
  readonly problems: readonly GraphProblem[];
};

function valueProblem(
  { name, type, required, allowed, minItems, description }: GraphParameter,
  value: GraphValue | undefined,
  effort: boolean,
): string | undefined {
  if (value === undefined) {
    return required ? `\`${name}\` is required; give it a value.` : undefined;
  }
  if (!fits(value, type)) return `\`${name}\` needs ${type}.`;
  if (tooShort(value, minItems)) {
    return `\`${name}\` needs at least ${minItems} in its list; give ${minItems} or more. It is: ${description}`;
  }
  if (effort && !isEffort(value)) {
    return `\`${name}\` chooses an effort; use one of ${EFFORT_LIST}.`;
  }
  return allowed && !isOneOf(value, allowed)
    ? `\`${name}\` is not an allowed value; use one of ${JSON.stringify(allowed)}.`
    : undefined;
}

/** `shapes` are those that the graph may nest. */
export function startValues(
  graph: Graph,
  given: RunValues,
  shapes: KnownParts["shapes"],
): StartValues {
  const efforts = effortParameters(graph, shapes);
  const unknown = Object.keys(given)
    .filter((name) => !parameterOf(graph, name))
    .map((name) => ({
      at: atParameter(name),
      problem: `There is no parameter \`${name}\`; leave it out.`,
    }));
  const declared = (graph.parameters ?? []).map((parameter) => {
    const { name } = parameter;
    const value = Object.hasOwn(given, name) ? given[name] : parameter.default;
    return { parameter, value };
  });
  const wrong = declared.flatMap(({ parameter, value }) => {
    const effort = efforts.includes(parameter.name);
    const problem = valueProblem(parameter, value, effort);
    return problem ? [{ at: atParameter(parameter.name), problem }] : [];
  });
  const values = declared.flatMap(({ parameter, value }) =>
    value === undefined ? [] : [[parameter.name, value] as const],
  );
  return {
    values: Object.fromEntries(values),
    problems: [...unknown, ...wrong],
  };
}
