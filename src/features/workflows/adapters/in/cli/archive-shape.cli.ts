import { ArchiveShapeCommand } from "../../../commands/archive-shape/archive-shape.command.ts";
import { type Ctx, HUMAN, one } from "./format.cli.ts";

export function archiveShapeCommand(
  ctx: Ctx,
  args: string[],
  restore: boolean,
): void {
  const ref = one(args, `${restore ? "restore" : "archive"} needs <ref>`);
  const shape = ctx.features.shapes.archive.execute(
    new ArchiveShapeCommand({ actor: HUMAN, tainted: false }, ref, restore),
  );
  ctx.out(
    `${shape.name} in scope ${shape.scope} is ${shape.status} (${shape.id})`,
  );
}
