// Who may see a shape, start it, change it and make it persistent
// (docs/plan/workflow-graphs/semantics.md, "Shapes written by agents"). Each
// answers with the reason when it is no, and `undefined` when it is yes.

import type { Shape, ShapeScope, ShapeSummary } from "./shape.ts";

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
  shape: ShapeSummary,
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
  shape: ShapeSummary,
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

export type ApprovalRequest = {
  readonly actor: ShapeActor;
  /** The agent manages tasks or plugins, or runs evals. */
  readonly specialPowers: boolean;
  /** Every shape the graph nests, at any level. */
  readonly nested: readonly Shape[];
};

/** Why a start needs approval: it names every shape that does. */
export function approvalReason(
  shape: Shape,
  { actor, specialPowers, nested }: ApprovalRequest,
): string | undefined {
  if (actor.kind === "human" || !specialPowers) return undefined;
  const trusted = ({ origin: { kind, id } }: Shape) =>
    kind === "maorch" ||
    kind === "human" ||
    (kind === "agent" && id === actor.agent);
  const unique = new Map([shape, ...nested].map((s) => [s.id, s]));
  const others = [...unique.values()].filter((s) => !trusted(s));
  if (others.length === 0) return undefined;
  const names = others.map(
    (s) =>
      `\`${s.name}\` (${s.id}), made by the ${s.origin.kind} \`${s.origin.id}\``,
  );
  return `\`${shape.name}\` needs approval: an agent with special powers starts it, and it runs ${names.join("; ")}.`;
}

/** A persistent shape cannot nest an ephemeral one, which would expire. */
function nestingProblem(nested: readonly ShapeSummary[]): string | undefined {
  const passing = nested.filter((n) => n.lifetime === "ephemeral");
  if (passing.length === 0) return undefined;
  const names = passing.map((n) => `\`${n.name}\` (${n.id})`).join(", ");
  return `It nests ephemeral shapes, which would expire: ${names}; make them persistent first.`;
}

export type ChangeRequest = {
  readonly actor: ShapeActor;
  /** The thread that asks is tainted. */
  readonly tainted: boolean;
  /** Every shape the new graph nests, at any level. */
  readonly nested: readonly ShapeSummary[];
};

/** Why `actor` may not make a new version of the shape. */
export function changeProblem(
  shape: ShapeSummary,
  { actor, tainted, nested }: ChangeRequest,
): string | undefined {
  const hidden = seeProblem(shape, actor);
  if (hidden) return hidden;
  const { kind, id } = shape.origin;
  if (
    kind === "maorch" ||
    kind === "plugin" ||
    (kind === "human" && actor.kind === "agent")
  ) {
    return `\`${shape.name}\` was made by the ${kind} \`${id}\`; copy it under another name.`;
  }
  if (shape.lifetime === "ephemeral") {
    return actor.kind === "human"
      ? `\`${shape.name}\` is ephemeral and stays an agent's; make it persistent first.`
      : undefined;
  }
  if (actor.kind === "agent") {
    if (!isOwnProject(shape.scope, actor.project)) {
      return `\`${shape.name}\` is not a shape of your project; copy it under another name.`;
    }
    if (tainted) {
      return "A tainted thread cannot change a persistent shape; ask the human to.";
    }
  }
  return nestingProblem(nested);
}

/**
 * Why nobody archives or restores the shape by hand. The sync of the defaults
 * does, so this is apart from `archiveProblem`.
 */
export function defaultProblem(shape: ShapeSummary): string | undefined {
  if (shape.origin.kind === "plugin") {
    return `\`${shape.name}\` is a shape of the plugin \`${shape.origin.id}\` and is not archived or restored by hand, since the next sync would undo it; disable the plugin or remove the workflow instead.`;
  }
  return shape.origin.kind === "maorch"
    ? `\`${shape.name}\` is a default of maorch and is not archived or restored by hand, since the next sync would undo it; switch the default off or on instead.`
    : undefined;
}

/** An archived shape is hidden from agents, which would keep it from restoring. */
export const inUse = <S extends ShapeSummary>(shape: S): S =>
  shape.status === "archived" ? { ...shape, status: "active" } : shape;

export type ArchiveRequest = Pick<ChangeRequest, "actor" | "tainted"> & {
  /** The active persistent shapes that nest it, when it is to be archived. */
  readonly nestedBy?: readonly ShapeSummary[];
};

/**
 * Why `actor` may not archive the shape or bring it back: the human may for any
 * persistent one, an agent for one it may change, archived or not. A nested
 * shape stays in use.
 */
export function archiveProblem(
  shape: ShapeSummary,
  { actor, tainted, nestedBy = [] }: ArchiveRequest,
): string | undefined {
  const hidden = seeProblem(inUse(shape), actor);
  if (hidden) return hidden;
  if (shape.lifetime === "ephemeral") {
    return `\`${shape.name}\` is ephemeral and is not archived; it expires with its tree.`;
  }
  const refused =
    actor.kind === "human"
      ? undefined
      : changeProblem(inUse(shape), { actor, tainted, nested: [] });
  if (refused || nestedBy.length === 0) return refused;
  const names = nestedBy.map((s) => `\`${s.name}\` (${s.scope})`).join(", ");
  return `\`${shape.name}\` is nested by ${names}; change or archive those first.`;
}

export type PersistRequest = {
  readonly actor: ShapeActor;
  /** A scope beyond the agent's own project has the human's approval. */
  readonly approved?: boolean | undefined;
  /** The thread that asks is tainted. */
  readonly tainted: boolean;
  /** The name and scope it would have as a persistent shape. */
  readonly name: string;
  readonly scope: ShapeScope;
  /** Every shape it nests, at any level. */
  readonly nested: readonly ShapeSummary[];
  /** The shapes that may already have the name. */
  readonly shapes: readonly ShapeSummary[];
};

export function persistProblem(
  shape: ShapeSummary,
  { actor, approved, tainted, name, scope, nested, shapes }: PersistRequest,
): string | undefined {
  const hidden = seeProblem(shape, actor);
  if (hidden) return hidden;
  if (shape.lifetime === "persistent") {
    return `\`${shape.name}\` is already persistent; start it by its name.`;
  }
  const nesting = nestingProblem(nested);
  if (nesting) return nesting;
  if (actor.kind === "human") return undefined;
  if (shape.tainted || tainted) {
    return "A tainted thread cannot make a shape persistent; ask the human to.";
  }
  if (!isOwnProject(scope, actor.project)) {
    // Another project is never an agent's to write, approved or not.
    return approved && !scope.startsWith("project:")
      ? undefined
      : "An agent makes a shape persistent only in its own project; ask the human for another scope.";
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
