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
  const iso = /^\d{4}-\d{2}-\d{2}/.test(raw) ? Date.parse(raw) : Number.NaN;
  const ms = days ? nowMs - Number(days[1]) * DAY_MS : iso;
  // A span can reach past the dates a Date holds: its time is NaN there.
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) {
    throw new ScorecardsError(
      "bad_request",
      `since must be an ISO date or a number of days like 7d, got '${raw}'`,
    );
  }
  return at.toISOString();
}
