// The statistics of evals as pure functions (ADR 0162 §6). A ratio or an
// interval is null when it has nothing to divide by.

export type Verdict = "pass" | "fail" | "unknown";

export type Interval = { low: number; high: number };

/** The 95% z value. */
const Z95 = 1.96;

/** Wilson score interval of `pass` out of `n`; null when `n` is 0. */
export function wilson(pass: number, n: number, z = Z95): Interval | null {
  if (n <= 0) return null;
  const p = pass / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** C(c, k) / C(n, k) as a product, for 0 <= k and k <= n. */
function chooseRatio(n: number, c: number, k: number): number {
  let ratio = 1;
  for (let i = 0; i < k; i++) ratio *= Math.max(0, c - i) / (n - i);
  return ratio;
}

/**
 * pass^k: the mean over cases with at least `k` trials of the chance that `k`
 * trials drawn from the case's `n` all pass (`c` passed). Null when no case
 * has `k` trials.
 */
export function passHatK(
  cases: { n: number; c: number }[],
  k: number,
): number | null {
  const usable = cases.filter((x) => x.n >= k);
  if (usable.length === 0) return null;
  const sum = usable.reduce((s, x) => s + chooseRatio(x.n, x.c, k), 0);
  return sum / usable.length;
}
