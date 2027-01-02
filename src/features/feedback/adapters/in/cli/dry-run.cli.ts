// `feedback reactions dry-run <file>... [--model haiku|sonnet] [--db <path>]`
// (ADR 0172): what the reader would rate in past transcripts, one call per
// message that has a finished task to be about. No setting, cap or read is
// touched, nothing is stored.

import { readFileSync } from "node:fs";
import { claimsFrom } from "../../../../../adapters/in/cli/subscription/transcript-claims.ts";
import { humanMessages } from "../../../../../adapters/in/cli/subscription/transcript-reactions.ts";
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type {
  DryRunReport,
  DryRunTranscript,
} from "../../../domain/model/dry-run-report.ts";
import {
  REACTION_MODELS,
  type ReactionModel,
} from "../../../domain/model/feedback-values.ts";
import type { TryReactionReaderPort } from "../../../ports/in/try-reaction-reader.port.ts";
import { TryReactionReaderQuery } from "../../../queries/try-reaction-reader/try-reaction-reader.query.ts";

/** A whole transcript as the dry run reads it: the tasks it created and the human's messages. */
function readTranscript(path: string): DryRunTranscript {
  const lines = readFileSync(path, "utf8").split("\n");
  return {
    tasks: claimsFrom(lines)
      .subscribe.map((s) => s.target)
      .filter((t) => t.startsWith("task:"))
      .map((t) => t.slice("task:".length)),
    messages: humanMessages(lines),
  };
}

const money = (v: number | null) => (v === null ? "$-" : `$${v.toFixed(4)}`);
const quoted = (v: string | null) => (v === null ? "-" : JSON.stringify(v));

/** One line per call, then the totals and the count of each rating. */
export function reportLines(r: DryRunReport): string[] {
  return [
    ...r.lines.map((l) =>
      [
        l.task ?? "-",
        l.rating,
        quoted(l.quote),
        quoted(l.lesson),
        money(l.costUsd),
      ].join("  "),
    ),
    `calls ${r.lines.length}  total ${money(r.totalCostUsd)}  mean ${money(r.meanCostUsd)}`,
    `ratings good ${r.ratings.good}  mixed ${r.ratings.mixed}  bad ${r.ratings.bad}  none ${r.ratings.none}  unread ${r.ratings.unread}`,
  ];
}

export async function dryRunCommand(
  files: string[],
  io: {
    model?: string | undefined;
    out: (line: string) => void;
    /** Opens what reads the database; `main` opens it read only, with no migration. */
    open: () => { tryReader: TryReactionReaderPort; close: () => void };
  },
): Promise<void> {
  if (files.length === 0) {
    throw new UsageError("feedback reactions dry-run <transcript.jsonl>...");
  }
  const model = io.model ?? "haiku";
  if (!REACTION_MODELS.includes(model as ReactionModel)) {
    throw new UsageError(
      `--model must be one of ${REACTION_MODELS.join(", ")}`,
    );
  }
  const transcripts = files.map(readTranscript);
  const { tryReader, close } = io.open();
  const report = await tryReader
    .execute(new TryReactionReaderQuery(transcripts, model as ReactionModel))
    .finally(close);
  for (const line of reportLines(report)) io.out(line);
}
