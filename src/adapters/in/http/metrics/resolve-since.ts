const RANGES: Record<string, number> = {
  "1h": 3_600_000,
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
};

export const SINCE_TEXT = "since must be 1h, 24h, 7d, 30d or an ISO time";

/**
 * `1h`, `24h`, `7d` or `30d` before `now`, or an ISO time as given; undefined
 * for no range, null for anything else.
 */
export function resolveSince(
  raw: string | undefined,
  now: number,
): string | undefined | null {
  if (raw === undefined || raw === "") return undefined;
  const span = RANGES[raw];
  if (span !== undefined) return new Date(now - span).toISOString();
  const at = /^\d{4}-\d\d-\d\d/.test(raw) ? Date.parse(raw) : Number.NaN;
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}
