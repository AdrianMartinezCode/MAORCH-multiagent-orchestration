// `pnpm cli feedback [<task_id>] [--json]`, `feedback reactions ...`, `feedback confirm <fb_id>`.

import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { reactionsCommand } from "./change-reaction-settings.cli.ts";
import { confirmReactionCommand } from "./confirm-reaction.cli.ts";
import { listFeedbackCommand } from "./list-feedback.cli.ts";

export const FEEDBACK_CLI: CliCommand = {
  name: "feedback",
  usage: [
    "feedback [<task_id>] [--json]           feedback on task results: rating, status, outcome",
    "feedback reactions status|on|off        rate tasks from your reactions in a Claude session (off by default)",
    "    reactions cap <n>                   most reads a day (default 40)",
    "    reactions model haiku|sonnet        which model reads them (default haiku)",
    "    reactions dry-run <file>...         read past transcripts with the real reader and print what it would rate (--model, --db; writes nothing)",
    "feedback confirm <fb_id>                make a rating read from a reaction your own",
  ].join("\n  "),
  async run(ctx, rest) {
    if (rest[0] === "reactions") {
      reactionsCommand(ctx, rest.slice(1));
      return;
    }
    if (rest[0] === "confirm") {
      await confirmReactionCommand(ctx, rest.slice(1));
      return;
    }
    if (rest.length > 1)
      throw new UsageError("feedback takes at most <task_id>");
    listFeedbackCommand(ctx, {
      ...(rest[0] && { taskId: rest[0] }),
      json: ctx.json,
    });
  },
};
