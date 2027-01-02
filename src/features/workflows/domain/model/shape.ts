// A shape: the stored, versioned template of a workflow graph
// (docs/plan/workflow-graphs/design.md, "Shape"). Who may use one is in
// `shape-access.ts`, and which one a name means in `shape-name.ts`. Nothing
// deletes a shape.

import { InvalidShapeError } from "../errors/invalid-shape.error.ts";
import { ShapeNotEditableError } from "../errors/shape-not-editable.error.ts";
import type { Graph } from "./graph.ts";

export type ShapeScope = "global" | `plugin:${string}` | `project:${string}`;

/** Where the content of a version comes from, and which one of that kind. */
export type ShapeOrigin = {
  readonly kind: "maorch" | "plugin" | "agent" | "human";
  readonly id: string;
};

/** Who made a version, in which task and when. */
export type ShapeMadeBy = {
  readonly agent: string | null;
  readonly task: string | null;
  readonly at: string;
};

/** One version of one shape. */
export type ShapeVersionRef = {
  readonly id: string;
  readonly version: number;
};

export type ShapeLifetime = "ephemeral" | "persistent";

export type ShapeStatus = "draft" | "active" | "archived" | "expired";

/** What a new version or a copy may replace. */
type ShapeContent = {
  readonly title: string;
  readonly description: string;
  readonly whenToUse: string;
  readonly notFor: string;
  readonly graph: Graph;
};

/** What each version records about its maker. */
type ShapeAuthor = {
  readonly origin: ShapeOrigin;
  readonly madeBy: ShapeMadeBy;
  /** The thread that made it was tainted, or that of what it was made from. */
  readonly tainted: boolean;
};

export type ShapeFields = ShapeContent &
  ShapeAuthor & {
    readonly id: string;
    readonly name: string;
    readonly scope: ShapeScope;
    readonly lifetime: ShapeLifetime;
    readonly status: ShapeStatus;
    /** The top task of the tree an ephemeral shape was made in. */
    readonly topTask?: string;
    /** The server itself starts it: switching the defaults off leaves it. */
    readonly system?: true;
    /** The ephemeral shape a persistent one was made from. */
    readonly madeFrom?: ShapeVersionRef;
  };

type Versioned = ShapeFields & { readonly version: number };

export type EphemeralShape = Versioned & {
  readonly lifetime: "ephemeral";
  readonly status: Exclude<ShapeStatus, "archived">;
  readonly origin: ShapeOrigin & { readonly kind: "agent" };
  readonly topTask: string;
};

export type PersistentShape = Versioned & {
  readonly lifetime: "persistent";
  readonly status: Exclude<ShapeStatus, "expired">;
  readonly topTask?: undefined;
};

export type Shape = EphemeralShape | PersistentShape;

/** A shape without its graph: enough for lists and for changes of status. */
export type ShapeSummary = Omit<Versioned, "graph">;

/** A new version: who changes the shape, and what changes. */
export type ShapeChange = ShapeAuthor & Partial<ShapeContent>;

/** A copy: its own identity and maker; the rest is the original's. */
export type ShapeCopy = Omit<ShapeFields, "name" | keyof ShapeContent> &
  Partial<ShapeContent & { readonly name: string }>;

function ephemeralProblem(fields: ShapeFields): string | undefined {
  const { status, origin, topTask, system, madeFrom } = fields;
  if (status === "archived") {
    return "An ephemeral shape is not archived; expire it.";
  }
  if (origin.kind !== "agent") {
    return "Only an agent makes an ephemeral shape; make a persistent one.";
  }
  if (system) {
    return "The server starts no ephemeral shape; make a persistent one.";
  }
  if (madeFrom) {
    return "Only a persistent shape is made from an ephemeral one; leave it out.";
  }
  return topTask
    ? undefined
    : "An ephemeral shape needs the top task of the tree it was made in.";
}

function persistentProblem(fields: ShapeFields): string | undefined {
  const { status, origin, topTask, system } = fields;
  if (status === "expired") {
    return "A persistent shape does not expire; archive it.";
  }
  if (system && origin.kind !== "maorch") {
    return "The server starts only shapes of maorch; leave `system` out.";
  }
  return topTask === undefined
    ? undefined
    : "A persistent shape has no top task; leave it out.";
}

function made(fields: ShapeFields, version: number): Shape {
  const problem =
    fields.lifetime === "ephemeral"
      ? ephemeralProblem(fields)
      : persistentProblem(fields);
  if (problem) throw new InvalidShapeError(problem);
  return { ...fields, version } as Shape;
}

type Changed<S> = { readonly shape: S } | { readonly problem: string };

type Stateful = Pick<ShapeSummary, "name" | "lifetime" | "status">;

const withStatus = <S extends Stateful>(
  shape: S,
  status: ShapeStatus,
): Changed<S> => ({
  shape: shape.status === status ? shape : { ...shape, status },
});

export const Shape = {
  /** The first version of a shape. */
  create(fields: ShapeFields): Shape {
    return made(fields, 1);
  },

  /**
   * The next version. Its origin is whoever changed it, so that an agent's text
   * never passes for a human's. A `maorch` or `plugin` shape takes one only from
   * that same source; anyone else copies it.
   */
  newVersion(shape: Shape, change: ShapeChange): Shape {
    const { kind, id } = shape.origin;
    const own = change.origin.kind === kind && change.origin.id === id;
    if ((kind === "maorch" || kind === "plugin") && !own) {
      throw new ShapeNotEditableError(shape.name, kind);
    }
    const tainted = shape.tainted || change.tainted;
    return made({ ...shape, ...change, tainted }, shape.version + 1);
  },

  /** Another shape that starts from this one, with its own origin. */
  copy(original: Shape, copy: ShapeCopy): Shape {
    const { name, title, description, whenToUse, notFor, graph } = original;
    return Shape.create({
      name,
      title,
      description,
      whenToUse,
      notFor,
      graph,
      ...copy,
      tainted: original.tainted || copy.tainted,
    });
  },

  /** For when the top task of its tree ends. The version stays the same. */
  expire<S extends Stateful>(shape: S): Changed<S> {
    if (shape.lifetime === "persistent") {
      return {
        problem: `\`${shape.name}\` is persistent and does not expire; archive it.`,
      };
    }
    return withStatus(shape, "expired");
  },

  /** Takes a persistent shape out of use. The version stays the same. */
  archive<S extends Stateful>(shape: S): Changed<S> {
    if (shape.lifetime === "ephemeral") {
      return {
        problem: `\`${shape.name}\` is ephemeral and is not archived; it expires with its tree.`,
      };
    }
    return withStatus(shape, "archived");
  },

  /** An archived shape is active again. An expired one does not come back. */
  restore<S extends Stateful>(shape: S): Changed<S> {
    if (shape.lifetime === "ephemeral") {
      return {
        problem: `\`${shape.name}\` is ephemeral and does not come back once expired; draw your own graph.`,
      };
    }
    return shape.status === "archived"
      ? withStatus(shape, "active")
      : { shape };
  },
};
