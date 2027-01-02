// Which shape a name means: the project's, then a plugin's, then the global one.
// An ephemeral shape is found by its id only, so it cannot stand in for another.
// Also what a name and the texts of a shape must be.

import type { GraphProblem } from "./graph-check-problem.ts";
import type { ShapeScope, ShapeSummary } from "./shape.ts";
import type { ShapeActor } from "./shape-access.ts";
import type { ShapeTexts } from "./shape-request.ts";

const GLOBAL_PREFIX = "global:";

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * `shapes` holds the latest version of each. Only an active persistent shape is
 * found by name, so a draft or archived one hides none in a wider scope.
 */
export function resolveShape<S extends ShapeSummary>(
  ref: string,
  shapes: readonly S[],
  project: string | null,
): { readonly shape: S } | { readonly problem: string } {
  const byId = shapes.find((s) => s.lifetime === "ephemeral" && s.id === ref);
  if (byId) return { shape: byId };

  const exact = ref.startsWith(GLOBAL_PREFIX);
  const name = exact ? ref.slice(GLOBAL_PREFIX.length) : ref;
  const named = shapes.filter(
    (s) =>
      s.lifetime === "persistent" && s.status === "active" && s.name === name,
  );
  const nearer = exact
    ? []
    : [
        named.filter(
          (s) => project !== null && s.scope === `project:${project}`,
        ),
        named.filter((s) => s.scope.startsWith("plugin:")),
      ];
  const levels = [...nearer, named.filter((s) => s.scope === "global")];
  const found = levels.find((level) => level.length > 0) ?? [];

  const [first, second] = found;
  if (!first) {
    return {
      problem: `No shape is named \`${ref}\`; use a listed name, or the id of an ephemeral one.`,
    };
  }
  if (second) {
    const scopes = found.map((s) => `\`${s.scope}\``).join(" and ");
    return {
      problem: `\`${ref}\` is a shape of ${scopes}; copy the one you want under another name.`,
    };
  }
  return { shape: first };
}

/**
 * The shape an actor means by `ref`: any id, or a name as `resolveShape` reads
 * it. An archived shape has its name too, looked at before or after those in use.
 */
export function findShape<S extends ShapeSummary>(
  ref: string,
  visible: readonly S[],
  project: string | null,
  first: "in-use" | "archived" = "in-use",
): { readonly shape: S } | { readonly problem: string } {
  const byId = visible.find((s) => s.id === ref);
  if (byId) return { shape: byId };
  const inUse = resolveShape(ref, visible, project);
  const archived = resolveShape(
    ref,
    visible
      .filter((s) => s.status === "archived")
      .map((s) => ({ ...s, status: "active" as const })),
    project,
  );
  const order =
    first === "in-use" ? [inUse, archived] : ([archived, inUse] as const);
  for (const found of order) {
    if (!("shape" in found)) continue;
    const shape = visible.find((s) => s.id === found.shape.id);
    if (shape) return { shape };
  }
  return "problem" in inUse ? inUse : { shape: inUse.shape };
}

/**
 * The human has no project, so a name can be of shapes in several scopes: it is
 * taken when it fits one persistent shape, and refused with their ids when it
 * fits more. Shapes in use come before archived ones, or after with `first`.
 */
function findForHuman<S extends ShapeSummary>(
  ref: string,
  visible: readonly S[],
  first: "in-use" | "archived",
): { readonly shape: S } | { readonly problem: string } {
  const byId = visible.find((s) => s.id === ref);
  if (byId) return { shape: byId };
  const exact = ref.startsWith(GLOBAL_PREFIX);
  const name = exact ? ref.slice(GLOBAL_PREFIX.length) : ref;
  const named = visible.filter(
    (s) =>
      s.lifetime === "persistent" &&
      s.name === name &&
      (!exact || s.scope === "global"),
  );
  const archived = named.filter((s) => s.status === "archived");
  const others = named.filter((s) => s.status !== "archived");
  const order =
    first === "in-use" ? [others, archived] : ([archived, others] as const);
  const found = order.find((level) => level.length > 0) ?? [];
  const [one, two] = found;
  if (!one) {
    return {
      problem: `No shape is named \`${ref}\`; use a listed name, or an id.`,
    };
  }
  if (!two) return { shape: one };
  const all = found.map((s) => `\`${s.id}\` (${s.scope})`).join(", ");
  return { problem: `\`${ref}\` fits several shapes; use an id: ${all}.` };
}

/** `findShape` for the actor that asks. What a graph names is not read so. */
export function findForActor<S extends ShapeSummary>(
  ref: string,
  visible: readonly S[],
  actor: ShapeActor,
  first: "in-use" | "archived" = "in-use",
): { readonly shape: S } | { readonly problem: string } {
  return actor.kind === "human"
    ? findForHuman(ref, visible, first)
    : findShape(ref, visible, actor.project, first);
}

/** What `actor` writes to name `shape`: its name when that finds it, else its id. */
export function refFor(
  shape: ShapeSummary,
  visible: readonly ShapeSummary[],
  actor: ShapeActor,
): string {
  if (actor.kind !== "human") return shapeRef(shape, visible, actor.project);
  const named = [shape.name, `${GLOBAL_PREFIX}${shape.name}`].find((ref) => {
    const found = findForHuman(ref, visible, "in-use");
    return "shape" in found && found.shape.id === shape.id;
  });
  return shape.lifetime === "persistent" && named ? named : shape.id;
}

const SCOPE = /^(global|(plugin|project):.+)$/;

export function scopeProblem(scope: string): string | undefined {
  return SCOPE.test(scope)
    ? undefined
    : `\`${scope}\` is no scope; use \`global\`, \`project:<name>\` or \`plugin:<id>\`.`;
}

/** What to write to name `shape`: its name when that finds it, else its id. */
export function shapeRef(
  shape: ShapeSummary,
  visible: readonly ShapeSummary[],
  project: string | null,
): string {
  const names = [shape.name, `${GLOBAL_PREFIX}${shape.name}`];
  const named = names.find((ref) => {
    const found = resolveShape(ref, visible, project);
    return "shape" in found && found.shape.id === shape.id;
  });
  return shape.lifetime === "persistent" && named ? named : shape.id;
}

/** The problems of the name and texts that are given. */
export function textProblems(
  texts: Partial<ShapeTexts>,
): readonly GraphProblem[] {
  const problems: GraphProblem[] = [];
  const { name, title, description, whenToUse } = texts;
  if (name !== undefined && !NAME.test(name)) {
    problems.push({
      at: "name",
      problem: `\`${name}\` is no name; use lowercase words joined by \`-\`, such as \`review-loop\`.`,
    });
  }
  for (const [at, text] of [
    ["title", title],
    ["description", description],
    ["when_to_use", whenToUse],
  ] as const) {
    if (text !== undefined && text.trim() === "") {
      problems.push({ at, problem: `\`${at}\` is empty; write it.` });
    }
  }
  return problems;
}

/**
 * A draft or active persistent shape has its name to itself in its scope.
 * `shapes` holds those that may have it.
 */
export function takenProblem(
  name: string,
  scope: ShapeScope,
  shapes: readonly ShapeSummary[],
): string | undefined {
  const holder = shapes.find(
    (s) =>
      s.lifetime === "persistent" &&
      (s.status === "active" || s.status === "draft") &&
      s.name === name &&
      s.scope === scope,
  );
  if (!holder) return undefined;
  return holder.origin.kind === "maorch"
    ? `\`${name}\` is a default of maorch; switch the default off, or choose another name.`
    : `The scope \`${scope}\` already has a shape named \`${name}\`; change that one, or choose another name.`;
}
