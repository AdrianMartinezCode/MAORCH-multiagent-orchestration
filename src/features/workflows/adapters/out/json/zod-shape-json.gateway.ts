// The mapper as the use cases see it. When a shape does not read, the texts it
// does have are still given, so that their problems are told in the same answer.
import type { Graph } from "../../../domain/model/graph.ts";
import type {
  ShapeDraftRead,
  ShapeTexts,
} from "../../../domain/model/shape-request.ts";
import type { ShapeJsonGateway } from "../../../ports/out/shape-json.gateway.ts";
import { readShapeContent, writeGraph } from "./shape-json.mapper.ts";

const TEXTS = [
  ["name", "name"],
  ["title", "title"],
  ["description", "description"],
  ["when_to_use", "whenToUse"],
  ["not_for", "notFor"],
] as const;

function textsOf(json: unknown): Partial<ShapeTexts> {
  if (typeof json !== "object" || json === null) return {};
  const source = json as Readonly<Record<string, unknown>>;
  return Object.fromEntries(
    TEXTS.flatMap(([written, domain]) => {
      const value = source[written];
      return typeof value === "string" ? [[domain, value]] : [];
    }),
  );
}

export class ZodShapeJsonGateway implements ShapeJsonGateway {
  read(json: unknown): ShapeDraftRead {
    const read = readShapeContent(json);
    return "value" in read
      ? { draft: read.value }
      : { problems: read.problems, texts: textsOf(json) };
  }

  write(graph: Graph): Readonly<Record<string, unknown>> {
    return writeGraph(graph);
  }
}
