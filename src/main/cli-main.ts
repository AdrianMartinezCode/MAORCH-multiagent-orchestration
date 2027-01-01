// `pnpm cli <command>`: reads the command line and chooses the command, by what
// it needs: a running server, a database read only, or one it may write.
import { parse } from "../adapters/in/cli/arguments.ts";
import type { MainIO } from "../adapters/in/cli/command-context.ts";
import { mcpStdioCli } from "../adapters/in/cli/external-caller/mcp-stdio.cli.ts";
import { waitNoticesCli } from "../adapters/in/cli/subscription/wait-notices.cli.ts";
import { usage } from "../adapters/in/cli/usage.ts";
import { UsageError } from "../adapters/in/cli/usage-error.ts";
import { adapterRegistry } from "../features/adapter-registry.ts";
import { dryRunCommand } from "../features/feedback/adapters/in/cli/dry-run.cli.ts";
import { ClaudeReactionReaderGateway } from "../features/feedback/adapters/out/claude/claude-reaction-reader.gateway.ts";
import { databaseCommand } from "./cli-database-commands.ts";
import { worktreesCommand } from "./cli-worktrees.ts";
import { feedbackDryRunModule } from "./feedback-dry-run.module.ts";

const defaultIO: MainIO = {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
};

/** Parses `argv` (without node and script), runs the command, returns the exit code. */
export async function main(
  argv: string[],
  io: MainIO = defaultIO,
): Promise<number> {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (e) {
    io.err(`${(e as Error).message}\n\n${usage()}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    // `<feature command> --help` shows that command's own usage.
    const own = command ? adapterRegistry.cli.get(command) : undefined;
    io.out(own ? `usage: pnpm cli ${own.usage.trim()}` : usage());
    return values.help ? 0 : 2;
  }

  // The stdio bridge talks to a running server, never to the database.
  if (command === "mcp-stdio") return mcpStdioCli(rest, values.port, io.err);

  // The Stop hook's waiter also talks only to the server (ADR 0118).
  if (command === "wait-notices") {
    return waitNoticesCli(rest, values.port, io.err);
  }

  // The reaction dry run reads the database read only, with no migration, so
  // it opens no store (ADR 0172).
  if (
    command === "feedback" &&
    rest[0] === "reactions" &&
    rest[1] === "dry-run"
  ) {
    try {
      await dryRunCommand(rest.slice(2), {
        model: values.model,
        out: io.out,
        open: () =>
          feedbackDryRunModule(values.db, new ClaudeReactionReaderGateway()),
      });
      return 0;
    } catch (e) {
      const help = e instanceof UsageError ? `\n\n${usage()}` : "";
      io.err(`error: ${(e as Error).message}${help}`);
      return e instanceof UsageError ? 2 : 1;
    }
  }

  // The sweep only reads the database, so it opens no store and migrates nothing.
  if (command === "worktrees") return worktreesCommand(values, io);

  return databaseCommand(command, rest, values, io);
}
