// The check of a graph before a write: against the agents, the teams and the
// shapes the store will have once the write is done, and what the write would do
// to the active persistent shapes that nest it. A graph names a nested shape and
// so runs its latest version, which is why those are checked again.
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import type { Graph } from "../../domain/model/graph.ts";
import { checkGraph } from "../../domain/model/graph-check.ts";
import type {
  GraphProblem,
  KnownShape,
} from "../../domain/model/graph-check-problem.ts";
import type { Shape, ShapeSummary } from "../../domain/model/shape.ts";
import {
  type ShapeActor,
  seeProblem,
  startProblem,
} from "../../domain/model/shape-access.ts";
import {
  knownShapeOf,
  nestedRefs,
  resolveNested,
} from "../../domain/model/shape-nesting.ts";
import type {
  CheckShapePort,
  ShapeChecked,
} from "../../ports/in/check-shape.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type {
  ShapeParts,
  ShapePartsReader,
} from "../../ports/out/shape-parts.reader.ts";
import type { CheckShapeQuery } from "./check-shape.query.ts";

type Known = { readonly known: KnownShape } | { readonly unusable: string };

/** One graph checked against the shapes of `pool`. */
type Pass = {
  readonly actor: ShapeActor;
  readonly parts: ShapeParts;
  readonly candidate: Shape;
  readonly pool: readonly ShapeSummary[];
  /** Shapes whose graphs are given rather than stored. */
  readonly given?: readonly Shape[] | undefined;
};

export class CheckShapeUseCase implements CheckShapePort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "list" | "get">,
    private readonly parts: ShapePartsReader,
  ) {}

  execute({
    actor,
    candidate,
    workspace,
    among,
    alone,
    also,
  }: CheckShapeQuery): ShapeChecked {
    const stored = among ?? this.shapes.list();
    const listed = this.parts.usableBy(actor, workspace);
    const parts = also
      ? {
          agents: [...listed.agents, ...also.agents],
          teams: [...listed.teams, ...also.teams],
        }
      : listed;
    const after = [...stored.filter((s) => s.id !== candidate.id), candidate];
    const pass = { actor, parts, candidate, pool: after, given: among };
    const nested = new Map<string, ShapeSummary>();
    const problems = this.check(pass, candidate, candidate.graph, nested);
    // Among given shapes each is checked itself, so none is looked for here.
    const broken =
      candidate.lifetime === "persistent" && !among && !alone
        ? this.broken(pass, { ...pass, pool: stored })
        : [];
    return {
      problems: [...problems, ...broken],
      nested: [...nested.values()],
    };
  }

  /** The active persistent shapes that pass now and would not after. */
  private broken(after: Pass, before: Pass): readonly GraphProblem[] {
    return before.pool.flatMap((shape) => {
      if (
        shape.id === after.candidate.id ||
        shape.lifetime !== "persistent" ||
        shape.status !== "active" ||
        seeProblem(shape, after.actor)
      ) {
        return [];
      }
      const read = this.graphOf(before, shape);
      if (!("graph" in read) || nestedRefs(read.graph).length === 0) return [];
      const told = ({ at, problem }: GraphProblem) => `${at}: ${problem}`;
      const held = new Set(
        this.check(before, shape, read.graph, new Map()).map(told),
      );
      const fresh = this.check(after, shape, read.graph, new Map())
        .map(told)
        .filter((problem) => !held.has(problem));
      return fresh.length === 0
        ? []
        : [
            {
              at: "graph",
              problem: `\`${shape.name}\` (${shape.scope}) nests it and would no longer pass its checks: ${fresh.join(" ")}`,
            },
          ];
    });
  }

  private graphOf(
    { candidate, given }: Pass,
    shape: ShapeSummary,
  ): { readonly graph: Graph } | { readonly unusable: string } {
    if (shape === candidate) return { graph: candidate.graph };
    const other = given?.find((s) => s.id === shape.id);
    if (other) return { graph: other.graph };
    try {
      const held = this.shapes.get(shape.id);
      return held
        ? { graph: held.graph }
        : { unusable: `\`${shape.name}\` is no longer there.` };
    } catch (e) {
      if (!(e instanceof UnreadableShapeError)) throw e;
      return {
        unusable: `\`${shape.name}\` (version ${e.version}) no longer reads: ${e.problem}`,
      };
    }
  }

  /** `nested` is filled with every shape found below `owner`. */
  private check(
    pass: Pass,
    owner: ShapeSummary,
    graph: Graph,
    nested: Map<string, ShapeSummary>,
  ): readonly GraphProblem[] {
    const { actor, parts, candidate, pool } = pass;
    const visible = pool.filter(
      (s) => s === candidate || !seeProblem(s, actor),
    );
    const done = new Map<string, Known>();

    const knownOf = (
      child: ShapeSummary,
      above: ReadonlySet<string>,
    ): Known => {
      if (child.id !== candidate.id) nested.set(child.id, child);
      const read = this.graphOf(pass, child);
      if (!("graph" in read)) return read;
      if (above.has(child.id)) {
        return child.id === owner.id
          ? { known: knownShapeOf(read.graph, child.id, {}) }
          : { unusable: `\`${child.name}\` would contain itself.` };
      }
      const refused =
        child === candidate ? undefined : startProblem(child, actor);
      if (refused) return { unusable: refused };
      const held = done.get(child.id);
      if (held) return held;
      const inner = below(read.graph, child, new Set([...above, child.id]));
      const [broken] = Object.entries(inner.unusable);
      const found: Known = broken
        ? {
            unusable: `\`${child.name}\` cannot be nested: in it, \`${broken[0]}\`: ${broken[1]}`,
          }
        : { known: knownShapeOf(read.graph, child.id, inner.shapes) };
      done.set(child.id, found);
      return found;
    };

    const below = (
      of: Graph,
      holder: ShapeSummary,
      above: ReadonlySet<string>,
    ) => {
      const shapes: [string, KnownShape][] = [];
      const unusable: [string, string][] = [];
      for (const ref of nestedRefs(of)) {
        const found = resolveNested(ref, holder, visible);
        const child =
          "shape" in found
            ? knownOf(found.shape, above)
            : { unusable: found.problem };
        if ("known" in child) shapes.push([ref, child.known]);
        else unusable.push([ref, child.unusable]);
      }
      return {
        shapes: Object.fromEntries(shapes),
        unusable: Object.fromEntries(unusable),
      };
    };

    return checkGraph(graph, {
      self: owner.id,
      agents: parts.agents,
      teams: parts.teams,
      ...below(graph, owner, new Set([owner.id])),
    });
  }
}
