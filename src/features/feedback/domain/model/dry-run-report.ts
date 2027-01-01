// What the dry run of the reaction reader says it would rate (ADR 0172).

import type { ReaderOutput, ReadRating } from "./reaction-reading.ts";

export type DryRunMessage = {
  uuid: string;
  /** When the human wrote it, ISO. */
  at: string;
  /** When the human's message before it was written, ISO, or null. */
  prevAt: string | null;
  text: string;
};

/** One transcript: the tasks it created and the human's messages in it. */
export type DryRunTranscript = {
  tasks: string[];
  messages: DryRunMessage[];
};

export type DryRunLine = {
  task: string | null;
  /** `unread` when the call failed or its answer was discarded. */
  rating: ReadRating | "unread";
  quote: string | null;
  lesson: string | null;
  costUsd: number | null;
};

export type DryRunReport = {
  lines: DryRunLine[];
  totalCostUsd: number;
  /** Total over the calls made, null with no call. */
  meanCostUsd: number | null;
  ratings: Record<ReadRating | "unread", number>;
};

export const dryRunLine = ({ reading, costUsd }: ReaderOutput): DryRunLine => ({
  task: reading?.task ?? null,
  rating: reading?.rating ?? "unread",
  quote: reading?.quote ?? null,
  lesson: reading?.lesson ?? null,
  costUsd,
});

export function dryRunReport(lines: DryRunLine[]): DryRunReport {
  const ratings = { good: 0, mixed: 0, bad: 0, none: 0, unread: 0 };
  let total = 0;
  for (const line of lines) {
    ratings[line.rating]++;
    total += line.costUsd ?? 0;
  }
  return {
    lines,
    totalCostUsd: total,
    meanCostUsd: lines.length > 0 ? total / lines.length : null,
    ratings,
  };
}
