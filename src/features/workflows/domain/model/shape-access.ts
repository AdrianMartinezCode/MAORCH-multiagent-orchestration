// Who may see a shape, start it and make it persistent
// (docs/plan/workflow-graphs/semantics.md, "Shapes written by agents"). Each
// answers with the reason when it is no, and `undefined` when it is yes.

import type { Shape, ShapeScope } from "./shape.ts";

export type ShapeActor =
  | { readonly kind: "human" }
  | {
      readonly kind: "agent";
      readonly agent: string;
      /** The top task of the tree it works in. */
      readonly topTask: string;
      readonly project: string | null;
    };

const isOwnProject = (scope: ShapeScope, project: string | null): boolean =>
  project !== null && scope === `project:${project}`;

/** The human sees every shape, the expired and archived ones included. */
export function seeProblem(
  shape: Shape,
  actor: ShapeActor,
): string | undefined {
  if (actor.kind === "human") return undefined;
  if (shape.lifetime === "ephemeral") {
    if (shape.topTask !== actor.topTask) {
      return `\`${shape.name}\` is an ephemeral shape of another tree of tasks; draw your own graph.`;
    }
    return shape.status === "active"
      ? undefined
      : `\`${shape.name}\` is ${shape.status}, and an ephemeral shape is used only while active; draw your own graph.`;
  }
  if (shape.status === "archived") {
    return `\`${shape.name}\` is archived; use another shape.`;
  }
  return !shape.scope.startsWith("project:") ||
    isOwnProject(shape.scope, actor.project)
    ? undefined
    : `\`${shape.name}\` belongs to another project; use one of yours or a global one.`;
}

export function startProblem(
  shape: Shape,
  actor: ShapeActor,
): string | undefined {
  const hidden = seeProblem(shape, actor);
  if (hidden) return hidden;
  if (shape.lifetime === "ephemeral" && actor.kind === "human") {
    return `\`${shape.name}\` is ephemeral and starts only in its own tree of tasks; make it persistent first.`;
  }
  return shape.status === "active"
    ? undefined
    : `\`${shape.name}\` is ${shape.status}; only an active shape starts.`;
}

/**
 * Why a start needs approval. `specialPowers` says whether the agent manages
 * tasks or plugins, or runs evals.
 */
export function approvalReason(
  shape: Shape,
  actor: ShapeActor,
  specialPowers: boolean,
): string | undefined {
  if (actor.kind === "human" || !specialPowers) return undefined;
  const { kind, id } = shape.origin;
  if (kind === "maorch" || kind === "human") return undefined;
  if (kind === "agent" && id === actor.agent) return undefined;
  return `\`${shape.name}\` was made by the ${kind} \`${id}\`, and an agent with special powers needs approval to start it.`;
}

export type PersistRequest = {
  readonly actor: ShapeActor;
  /** The thread that asks is tainted. */
  readonly tainted: boolean;
  /** The name and scope it would have as a persistent shape. */
  readonly name: string;
  readonly scope: ShapeScope;
  /** Every shape it nests, at any level. */
  readonly nested: readonly Shape[];
  /** The shapes that may already have the name. */
  readonly shapes: readonly Shape[];
};

export function persistProblem(
  shape: Shape,
  { actor, tainted, name, scope, nested, shapes }: PersistRequest,
): string | undefined {
  if (shape.lifetime === "persistent") {
    return `\`${shape.name}\` is already persistent; start it by its name.`;
  }
  const passing = nested.filter((n) => n.lifetime === "ephemeral");
  if (passing.length > 0) {
    const names = passing.map((n) => `\`${n.name}\` (${n.id})`).join(", ");
    return `It nests ephemeral shapes, which would expire: ${names}; make them persistent first.`;
  }
  if (actor.kind === "human") return undefined;
  if (shape.tainted || tainted) {
    return "A tainted thread cannot make a shape persistent; ask the human to.";
  }
  if (!isOwnProject(scope, actor.project)) {
    return "An agent makes a shape persistent only in its own project; ask the human for another scope.";
  }
  // The scope is a project's, so plugin and global are the wider ones.
  const wider = shapes.find(
    (s) =>
      s.lifetime === "persistent" &&
      s.name === name &&
      !s.scope.startsWith("project:"),
  );
  return wider
    ? `The wider scope \`${wider.scope}\` already has a shape named \`${name}\`; choose another name.`
    : undefined;
}
