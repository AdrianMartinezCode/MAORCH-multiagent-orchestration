// `pnpm cli memory [<agent>] [--json]` and its other forms (ADR 0125).
import { UsageError } from "../../../../../adapters/in/cli/commands.ts";
import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { confirmNoteChangeCli } from "./confirm-note-change.cli.ts";
import { getAgentMemoryCli } from "./get-agent-memory.cli.ts";
import { getMemoryOverviewCli } from "./get-memory-overview.cli.ts";
import { getPersonalNotesCli } from "./get-personal-notes.cli.ts";
import { importNotesCli } from "./import-notes.cli.ts";
import { listNoteChangesCli } from "./list-note-changes.cli.ts";
import { rejectNoteChangeCli } from "./reject-note-change.cli.ts";

const optional = (v: string | boolean | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

export const MEMORY_CLI: CliCommand = {
  name: "memory",
  usage: `memory [<agent>] [--json]               agents' notes: a count line per agent, or one agent's
                                          role and project topics (--json: the API view)
  memory --projects [--json]              every agent's notes by project, with the human's Claude
                                          notes next to them (--json: GET /api/memory)
  memory --claude [<path>] [--json]       the human's Claude Code notes for a repo (default: the
                                          current directory), read-only (--json: GET /api/memory/claude)
  memory import [--agent <id>] [--dry-run]
                                          move the old agents/<id>/memory/MEMORY.md into scoped
                                          imported topics, then delete it (--dry-run: only print)
  memory changes [--all] [--json]         edits and deletes outside sessions proposed, waiting for you
                                          (--all: decided ones too)
  memory confirm <id>                     apply one proposed change to the note, once
  memory reject <id> [--reason <text>]    drop one proposed change`,
  run(ctx, rest) {
    const root = optional(ctx.flags.memory) ?? defaultMemoryRoot();
    if (rest[0] === "changes") {
      if (rest.length > 1) throw new UsageError("memory changes takes no <id>");
      listNoteChangesCli(ctx, ctx.flags.all === true);
      return;
    }
    if (rest[0] === "confirm" || rest[0] === "reject") {
      const id = rest[1];
      if (id === undefined || rest.length > 2) {
        throw new UsageError(`memory ${rest[0]} takes one <id>`);
      }
      if (rest[0] === "reject") {
        rejectNoteChangeCli(ctx, id, optional(ctx.flags.reason));
        return;
      }
      confirmNoteChangeCli(ctx, root, id);
      return;
    }
    if (rest[0] === "import") {
      if (rest.length > 1)
        throw new UsageError("memory import takes no <agent>; use --agent");
      const agent = optional(ctx.flags.agent);
      importNotesCli(ctx, root, {
        ...(agent !== undefined && { agent }),
        dryRun: ctx.flags["dry-run"] === true,
      });
      return;
    }
    if (ctx.flags.projects === true) {
      if (rest.length > 0)
        throw new UsageError("memory --projects takes no arguments");
      getMemoryOverviewCli(ctx, optional(ctx.flags.memory));
      return;
    }
    if (ctx.flags.claude === true) {
      if (rest.length > 1)
        throw new UsageError("memory --claude takes at most one <path>");
      getPersonalNotesCli(ctx, rest[0] ?? process.cwd());
      return;
    }
    if (rest.length > 1)
      throw new UsageError("memory takes at most one <agent>");
    getAgentMemoryCli(ctx, root, rest[0]);
  },
};
