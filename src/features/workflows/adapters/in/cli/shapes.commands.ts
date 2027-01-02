// `pnpm cli shapes`: the human's view of workflow shapes. It opens the database
// itself; every write is one immediate transaction, so a running server is safe.

import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { archiveShapeCommand } from "./archive-shape.cli.ts";
import { defaultShapesCommand } from "./default-shapes.cli.ts";
import { importShapeCommand } from "./import-shape.cli.ts";
import { listShapesCommand } from "./list-shapes.cli.ts";
import {
  cancelRunCommand,
  decideRunCommand,
  listRunsCommand,
  reviseRunCommand,
  showRunCommand,
  workflowUseCommand,
} from "./runs.cli.ts";
import { exportShapeCommand, showShapeCommand } from "./show-shape.cli.ts";

export const SHAPES_CLI: CliCommand = {
  name: "shapes",
  usage: [
    "shapes list [--all] [--json]            workflow shapes, active ones unless --all",
    "shapes show <ref> [--version <n>] [--json]  one shape: its texts, versions and graph",
    "shapes export <ref> [--version <n>]     the JSON that import reads",
    "shapes import <file> [--scope <s>]      a new persistent shape of yours (scope global)",
    "    import <file> --change <ref> [--version <n>]  its next version, based on <n> (default: the latest)",
    "shapes archive|restore <ref>            take a shape out of use, or back in",
    "shapes defaults [--json]                the MAORCH defaults and their state",
    "    defaults on|off [<name>]            switch all of them, or one",
    "shapes runs [--shape <id>] [--task <id>] [--all] [--json]  runs, the 20 newest unless --all; * marks the open ones",
    "shapes use [--json]                     runs of each agent: of a stored shape, adapted, drawn; and shapes it kept",
    "shapes run <id> [--json]                a run's whole record: revisions, attempts, outputs",
    "shapes cancel-run <id> [--reason <text>]  cancel a run and its tasks",
    "shapes decide <run> <step> <decision> [<outcome>]  take, again, skip, end or fail a held step",
    "    decide ... [--item <n>] [--outputs <json>]  one item of a list; outputs the step lacks",
    "shapes revise <run> [--file <graph.json>] [--budget <usd>] [--reason <text>]  change an open run",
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
      case "runs":
        return listRunsCommand(ctx, args);
      case "use":
        return workflowUseCommand(ctx, args);
      case "run":
        return showRunCommand(ctx, args);
      case "cancel-run":
        return cancelRunCommand(ctx, args);
      case "decide":
        return decideRunCommand(ctx, args);
      case "revise":
        return reviseRunCommand(ctx, args);
      default:
        throw new UsageError(
          "shapes needs: list | show | export | import | archive | restore | defaults | runs | use | run | cancel-run | decide | revise",
        );
    }
  },
};
