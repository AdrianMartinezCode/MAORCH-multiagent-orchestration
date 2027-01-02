// `pnpm cli shapes`: the human's view of workflow shapes. It opens the database
// itself; every write is one immediate transaction, so a running server is safe.

import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { archiveShapeCommand } from "./archive-shape.cli.ts";
import { defaultShapesCommand } from "./default-shapes.cli.ts";
import { importShapeCommand } from "./import-shape.cli.ts";
import { listShapesCommand } from "./list-shapes.cli.ts";
import { exportShapeCommand, showShapeCommand } from "./show-shape.cli.ts";

export const SHAPES_CLI: CliCommand = {
  name: "shapes",
  usage: [
    "shapes list [--all] [--json]            workflow shapes, active ones unless --all (being built: nothing runs them yet)",
    "shapes show <ref> [--version <n>] [--json]  one shape: its texts, versions and graph",
    "shapes export <ref> [--version <n>]     the JSON that import reads",
    "shapes import <file> [--scope <s>]      a new persistent shape of yours (scope global)",
    "    import <file> --change <ref> [--version <n>]  its next version, based on <n> (default: the latest)",
    "shapes archive|restore <ref>            take a shape out of use, or back in",
    "shapes defaults [--json]                the MAORCH defaults and their state",
    "    defaults on|off [<name>]            switch all of them, or one",
  ].join("\n  "),
  async run(ctx, rest) {
    const [sub, ...args] = rest;
    switch (sub) {
      case "list":
        return listShapesCommand(ctx, args);
      case "show":
        return showShapeCommand(ctx, args);
      case "export":
        return exportShapeCommand(ctx, args);
      case "import":
        return importShapeCommand(ctx, args);
      case "archive":
        return archiveShapeCommand(ctx, args, false);
      case "restore":
        return archiveShapeCommand(ctx, args, true);
      case "defaults":
        return defaultShapesCommand(ctx, args);
      default:
        throw new UsageError(
          "shapes needs: list | show | export | import | archive | restore | defaults",
        );
    }
  },
};
