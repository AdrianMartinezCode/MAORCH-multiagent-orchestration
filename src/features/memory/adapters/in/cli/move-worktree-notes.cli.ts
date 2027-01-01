// `memory move-worktrees`: moves the project notes kept under a git worktree's
// path into its repo's folder, after printing what it would do.
import { resolve } from "node:path";
import type { CliCommand } from "../../../../adapter-types.ts";
import { MoveWorktreeNotesCommand } from "../../../commands/move-worktree-notes/move-worktree-notes.command.ts";
import {
  INDEX_MAX,
  TOPIC_NOTES_MAX,
} from "../../../domain/model/memory-section.ts";
import type { Move, MovePlan } from "../../../domain/model/worktree-move.ts";
import { ListNoteChangesQuery } from "../../../queries/list-note-changes/list-note-changes.query.ts";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function moveLines(move: Move): string[] {
  const lines = [
    `${move.agent}: into projects/${move.targetKey} (${move.repo})`,
  ];
  for (const s of move.sources) {
    const topics = s.topics.map((t) => `${t.name} ${t.notes}`).join(", ");
    lines.push(
      `  from projects/${s.key} (${s.path})${s.outcome === "planned" ? "" : ` [${s.outcome}]`}`,
      `    topics: ${topics || "none"}`,
    );
    if (s.gone) lines.push("    worktree gone, repo taken from its path");
    if (s.reason) lines.push(`    source kept: ${s.reason}`);
  }
  for (const t of move.topics) {
    const how = t.overflowOf
      ? `overflow of '${t.overflowOf}' (a topic holds ${TOPIC_NOTES_MAX})`
      : t.before > 0 || t.from.length > 1
        ? "merged"
        : "new";
    lines.push(
      `  topic ${t.name}: ${t.before} -> ${count(t.after, "note")}, ${how}, from ${t.from.join(", ")}`,
    );
    for (const d of t.droppedDescriptions) {
      lines.push(`    description not kept: ${d}`);
    }
  }
  if (move.index > INDEX_MAX) {
    lines.push(
      `  OVER ${INDEX_MAX}: the prompt would list ${move.index} topics (role and project); ${move.index - INDEX_MAX} would not be shown`,
    );
  }
  return lines;
}

/** Waiting changes on moved or renamed notes: a note's id names its folder. */
function waiting(
  ctx: Parameters<CliCommand["run"]>[0],
  { moves, renames }: MovePlan,
): number {
  const moved = new Set([
    ...moves.flatMap((m) =>
      m.sources
        .filter((s) => s.outcome !== "kept")
        .map((s) => `${m.agent}/${s.key}`),
    ),
    ...renames.map((r) => `${r.agent}/${r.from}`),
  ]);
  return ctx.features.memory.listNoteChanges
    .execute(new ListNoteChangesQuery(false))
    .filter((c) => moved.has(`${c.agent}/${c.projectKey}`)).length;
}

export function moveWorktreeNotesCli(
  ctx: Parameters<CliCommand["run"]>[0],
  memoryRoot: string,
  options: {
    dryRun: boolean;
    agent?: string;
    only: string[];
    skip: string[];
  },
): void {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = `${resolve(memoryRoot)}.backup-${stamp}`;
  const run = (dryRun: boolean) =>
    ctx.features.memory.moveWorktreeNotes.execute(
      new MoveWorktreeNotesCommand(memoryRoot, {
        ...options,
        dryRun,
        backupDir,
      }),
    );
  const planned = run(true);
  // Printed first, so it is on screen whatever happens next.
  if (!options.dryRun && planned.moves.length > 0) {
    ctx.out(`backup of the affected folders: ${backupDir}`);
  }
  const pending = waiting(ctx, planned);
  // Run with no moves too: it renames what a run cut short left behind.
  const done = options.dryRun ? planned : run(false);
  if (done.moves.length === 0) ctx.out("no worktree notes to move");
  for (const move of done.moves) {
    for (const line of moveLines(move)) ctx.out(line);
  }
  for (const r of done.renames) {
    ctx.out(
      `${r.agent}: rename projects/${r.from} to projects/${r.to} (${r.path})`,
    );
  }
  for (const s of done.skipped) {
    ctx.out(`skipped ${s.agent}/${s.key} (${s.path}): ${s.reason}`);
  }
  if (pending > 0) {
    ctx.out(
      `${count(pending, "waiting change")} on these notes: a moved note has a new id, so confirm will mark the change stale; propose it again`,
    );
  }
  if (options.dryRun && done.moves.length + done.renames.length > 0) {
    ctx.out("dry run: nothing was written");
  }
}
