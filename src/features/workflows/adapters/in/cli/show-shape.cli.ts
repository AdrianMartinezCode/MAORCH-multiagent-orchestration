import type { ShapeDetail } from "../../../domain/model/shape-request.ts";
import { GetShapeQuery } from "../../../queries/get-shape/get-shape.query.ts";
import {
  type Ctx,
  graphLines,
  HUMAN,
  type JsonGraph,
  one,
  versionFlag,
} from "./format.cli.ts";

const read = (ctx: Ctx, ref: string, version?: number): ShapeDetail =>
  ctx.features.shapes.get.execute(new GetShapeQuery(HUMAN, ref, version));

function versions(ctx: Ctx, id: string): string[] {
  const latest = read(ctx, id).shape.version;
  return Array.from({ length: latest }, (_, i) => {
    const { shape } = read(ctx, id, i + 1);
    const { at } = shape.madeBy;
    return `  ${shape.version}  ${at}  ${shape.origin.kind}  ${shape.title}`;
  });
}

export function showShapeCommand(ctx: Ctx, args: string[]): void {
  const detail = read(ctx, one(args, "show needs <ref>"), versionFlag(ctx));
  if (ctx.json) {
    ctx.out(JSON.stringify(detail));
    return;
  }
  const { ref, shape } = detail;
  const graph = detail.graph as unknown as JsonGraph;
  const parameters = (graph.parameters ?? []).map((p) => {
    const need = p.required ? "required" : "optional";
    const fallback =
      p.default === undefined ? "" : `, default ${JSON.stringify(p.default)}`;
    return `  ${p.name} (${p.type}, ${need}${fallback}): ${p.description}`;
  });
  const lines = [
    `${ref}  ${shape.scope}  v${shape.version}  ${shape.origin.kind}  ${shape.status}`,
    `id: ${shape.id}`,
    `title: ${shape.title}`,
    `description: ${shape.description}`,
    `when to use: ${shape.whenToUse}`,
    `not for: ${shape.notFor}`,
    "versions:",
    ...versions(ctx, shape.id),
    ...(parameters.length > 0 ? ["parameters:", ...parameters] : []),
    ...graphLines(graph),
  ];
  for (const line of lines) ctx.out(line);
}

export function exportShapeCommand(ctx: Ctx, args: string[]): void {
  const { shape, graph } = read(
    ctx,
    one(args, "export needs <ref>"),
    versionFlag(ctx),
  );
  const { name, title, description, whenToUse, notFor } = shape;
  const content = {
    name,
    title,
    description,
    when_to_use: whenToUse,
    not_for: notFor,
    ...graph,
  };
  ctx.out(JSON.stringify(content, null, 2));
}
