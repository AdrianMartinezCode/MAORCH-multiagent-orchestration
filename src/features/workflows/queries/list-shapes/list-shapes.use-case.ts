// `list-shapes`: what an actor may see, without graphs.
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import type { Graph, GraphNode } from "../../domain/model/graph.ts";
import type { ShapeSummary } from "../../domain/model/shape.ts";
import { seeProblem } from "../../domain/model/shape-access.ts";
import { refFor } from "../../domain/model/shape-name.ts";
import type {
  ShapeListing,
  ShapeUse,
} from "../../domain/model/shape-request.ts";
import type { ListShapesPort } from "../../ports/in/list-shapes.port.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ListShapesQuery } from "./list-shapes.query.ts";

export class ListShapesUseCase implements ListShapesPort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "get" | "list">,
    private readonly runs: Pick<RunRepository, "shapeUse">,
  ) {}

  execute({ actor, statuses }: ListShapesQuery): readonly ShapeListing[] {
    const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
    // What `list` of the tool answers an agent stays as it was.
    const use = actor.kind === "human" ? this.runs.shapeUse() : undefined;
    return visible
      .filter((s) => statuses.includes(s.status))
      .map((s) => this.listing(s, refFor(s, visible, actor), use));
  }

  private listing(
    shape: ShapeSummary,
    ref: string,
    use: ReadonlyMap<string, ShapeUse> | undefined,
  ): ShapeListing {
    const graph = this.graphOf(shape.id);
    const parameters = graph && (graph.parameters ?? []).map((p) => p.name);
    return {
      ref,
      id: shape.id,
      name: shape.name,
      scope: shape.scope,
      version: shape.version,
      title: shape.title,
      description: shape.description,
      whenToUse: shape.whenToUse,
      notFor: shape.notFor,
      lifetime: shape.lifetime,
      status: shape.status,
      origin: shape.origin,
      ...(parameters ? { parameters } : {}),
      ...(use && {
        use: use.get(shape.id) ?? { runs: 0, open: 0, adapted: 0 },
        ...(graph && { nodes: byKind(graph.nodes) }),
      }),
    };
  }

  /** Of the active version; nothing for a shape that no longer reads. */
  private graphOf(id: string): Graph | undefined {
    try {
      return this.shapes.get(id)?.graph;
    } catch (e) {
      if (!(e instanceof UnreadableShapeError)) throw e;
      return undefined;
    }
  }
}

function byKind(
  nodes: readonly GraphNode[],
): NonNullable<ShapeListing["nodes"]> {
  const count: Partial<Record<GraphNode["kind"], number>> = {};
  for (const { kind } of nodes) count[kind] = (count[kind] ?? 0) + 1;
  return count;
}
