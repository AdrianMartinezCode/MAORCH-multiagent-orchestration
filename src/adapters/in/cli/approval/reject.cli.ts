import type { CliCommand } from "../../../../features/adapter-types.ts";
import { decide } from "./approve.cli.ts";

export const rejectCli: CliCommand = {
  name: "reject",
  usage:
    "reject <id> [--reason <text>]           reject one; the agent is told why",
  run: (ctx, rest) => decide(ctx, "reject", rest),
};
