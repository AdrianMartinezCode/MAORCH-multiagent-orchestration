import { readFileSync } from "node:fs";
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { ChangeShapeCommand } from "../../../commands/change-shape/change-shape.command.ts";
import { DefineShapeCommand } from "../../../commands/define-shape/define-shape.command.ts";
import type { ShapeScope } from "../../../domain/model/shape.ts";
import { GetShapeQuery } from "../../../queries/get-shape/get-shape.query.ts";
import { type Ctx, HUMAN, one, versionFlag } from "./format.cli.ts";

const BY = { actor: HUMAN, tainted: false } as const;

function contentOf(file: string): unknown {
  const text = readFileSync(file, "utf8");
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} does not read as JSON: ${(e as Error).message}`);
  }
}

export function importShapeCommand(ctx: Ctx, args: string[]): void {
  const file = one(args, "import needs <file>");
  const { scope, change } = ctx.flags;
  const version = versionFlag(ctx);
  if (typeof change === "string" && scope !== undefined) {
    throw new UsageError("a new version keeps its scope: leave --scope out");
  }
  if (change === undefined && version !== undefined) {
    throw new UsageError("--version goes with --change");
  }
  const { shapes } = ctx.features;
  const content = contentOf(file);
  const shape =
    typeof change === "string"
      ? shapes.change.execute(
          new ChangeShapeCommand(
            BY,
            change,
            version ??
              shapes.get.execute(new GetShapeQuery(HUMAN, change)).shape
                .version,
            content,
          ),
        )
      : shapes.define.execute(
          new DefineShapeCommand(
            BY,
            content,
            "persistent",
            (scope as ShapeScope | undefined) ?? "global",
          ),
        );
  ctx.out(
    `imported ${shape.name} version ${shape.version} in scope ${shape.scope} (${shape.id})`,
  );
}
