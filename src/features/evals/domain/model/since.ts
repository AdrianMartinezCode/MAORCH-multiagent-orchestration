// A `since` argument: an ISO date or date-time, or a number of days back.

import { ScorecardsError } from "../errors/scorecards.error.ts";

const DAY_MS = 86_400_000;

/** The ISO time of `raw`, or null when none was asked. */
export function parseSince(
  raw: string | undefined,
  nowMs: number,
): string | null {
  if (raw === undefined || raw === "") return null;
  const days = /^(\d+)d$/.exec(raw);
  if (days) return new Date(nowMs - Number(days[1]) * DAY_MS).toISOString();
  const ms = /^\d{4}-\d{2}-\d{2}/.test(raw) ? Date.parse(raw) : Number.NaN;
  if (Number.isNaN(ms)) {
    throw new ScorecardsError(
      "bad_request",
      `since must be an ISO date or a number of days like 7d, got '${raw}'`,
    );
  }
  return new Date(ms).toISOString();
}
