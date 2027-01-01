// Where each judged item (task, rubric) stands under automatic labelling (L2).
// Pure: the judge rows, resolved labels and attempts are given, and so is what
// has to be looked up.
import { JUDGE_AGENT } from "./eval-item.ts";
import type { LabelEvidence } from "./label.ts";
import type { LabellingSettings } from "./label-job.ts";
import type { FactRating } from "./scorecard-fact.ts";

export const DEFAULT_LABELLING_LIMIT = 50;
export const MAX_LABELLING_LIMIT = 200;

export const LABELLING_STATES = [
  "queued",
  "working",
  "labelled",
  "needs_human",
  "failed",
] as const;

export type LabellingState = (typeof LABELLING_STATES)[number];

export const isLabellingState = (s: string): s is LabellingState =>
  (LABELLING_STATES as readonly string[]).includes(s);

/** A good `maxRunning`. */
export const isRunningLimit = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 1;

/** A good `dailyUsd` or `taskUsd`. */
export const isAmountUsd = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0;

export type LabellingReason = "unsure" | "held_out";

export type ItemJudgeRow = {
  taskId: string;
  agent: string;
  rubric: string;
  rubricSha: string;
  judgeModel: string;
  verdict: "pass" | "fail" | "unknown";
  reason: string | null;
  at: string;
};

export type ItemLabel = {
  taskId: string;
  rubric: string;
  verdict: "pass" | "fail";
  by: string;
  at: string;
  rubricSha?: string;
  model?: string;
};

export type ItemJob = {
  taskId: string;
  rubric: string;
  rubricSha: string;
  attempt: number;
  labelTaskId: string;
  state: "working" | "labelled" | "unsure" | "failed" | "retried";
  verdict: "pass" | "fail" | "unsure" | null;
  rationale: string | null;
  evidence: LabelEvidence[];
  error: string | null;
  createdAt: string;
};

/** One item as `GET /api/evals/labelling` gives it. */
export type LabellingItem = {
  taskId: string;
  rubric: string;
  /** The rubric's current version; "" when it has no file. */
  rubricSha: string;
  agent: string;
  state: LabellingState;
  reason: LabellingReason | null;
  labelTaskId: string | null;
  attempts: number;
  /** When the running attempt started; null unless `working`. */
  startedAt: string | null;
  label: {
    verdict: "pass" | "fail";
    by: string;
    at: string;
    rubricSha: string | null;
    model: string | null;
  } | null;
  agentVerdict: "pass" | "fail" | "unsure" | null;
  rationale: string | null;
  evidence: LabelEvidence[];
  /** Over all the attempts; null when none has a cost. */
  costUsd: number | null;
  error: string | null;
  judges: Pick<
    ItemJudgeRow,
    "rubricSha" | "judgeModel" | "verdict" | "reason" | "at"
  >[];
  feedback: FactRating | null;
  /** When the latest judge answered. */
  judgedAt: string;
};

/**
 * The state of one item, the first rule that holds. `rubricSha` is the current
 * version (null: no rubric file) and `job` the latest attempt at it. The task's
 * rating (`feedback:<who>`) leaves the item to be labelled.
 */
export function itemState(item: {
  label: { by: string; rubricSha?: string } | null;
  rubricSha: string | null;
  heldOut: boolean;
  job: Pick<ItemJob, "state" | "error"> | null;
}): {
  state: LabellingState;
  reason: LabellingReason | null;
  error: string | null;
} {
  const is = (
    state: LabellingState,
    reason: LabellingReason | null = null,
    error: string | null = null,
  ) => ({ state, reason, error });
  const { label, rubricSha, job } = item;
  if (label?.by === "human") return is("labelled");
  // Only an agent's label records a rubric version.
  if (rubricSha !== null && label?.rubricSha === rubricSha) {
    return is("labelled");
  }
  if (item.heldOut) return is("needs_human", "held_out");
  if (rubricSha === null) return is("failed", null, "no rubric");
  if (job?.state === "working") return is("working");
  if (job?.state === "unsure") return is("needs_human", "unsure");
  if (job?.state === "failed") return is("failed", null, job.error);
  // An attempt that ended with a label is never made again, unless a label of
  // another version has replaced its own since.
  if (job?.state === "labelled" && label?.rubricSha === undefined) {
    return is("labelled");
  }
  return is("queued");
}

const RANK: Record<LabellingState, number> = {
  needs_human: 0,
  failed: 0,
  working: 1,
  queued: 2,
  labelled: 3,
};

const itemKey = (x: { taskId: string; rubric: string }): string =>
  `${x.taskId}\0${x.rubric}`;

const groupByItem = <T extends { taskId: string; rubric: string }>(
  rows: readonly T[],
): Map<string, T[]> => {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(itemKey(row));
    if (group) group.push(row);
    else groups.set(itemKey(row), [row]);
  }
  return groups;
};

/** One judged item with its judge rows, its label and the attempts it shows. */
export type ItemAttempts = {
  taskId: string;
  rubric: string;
  agent: string;
  /** The rubric's current version; null when it has no file. */
  sha: string | null;
  label: ItemLabel | null;
  /** Oldest first. */
  rows: ItemJudgeRow[];
  attempts: ItemJob[];
};

/**
 * The judged rows grouped by item, each with the attempts it shows. `judged` and
 * `jobs` come oldest first, `labels` holds the one that counts for each item and
 * `shas` the current version of each rubric that has a file.
 */
export function withAttempts(input: {
  judged: readonly ItemJudgeRow[];
  labels: readonly ItemLabel[];
  jobs: readonly ItemJob[];
  shas: ReadonlyMap<string, string>;
}): ItemAttempts[] {
  const labels = new Map(input.labels.map((l) => [itemKey(l), l]));
  const jobs = groupByItem(input.jobs);
  return [...groupByItem(input.judged)].map(([key, rows]) => {
    const { taskId, rubric, agent } = rows[0] as ItemJudgeRow;
    const label = labels.get(key) ?? null;
    const sha = input.shas.get(rubric) ?? null;
    const all = jobs.get(key) ?? [];
    // The attempts shown are those at the current version. The human's label
    // stands through a new version, and so does what the agent said before it.
    let attempts = all.filter((j) => j.rubricSha === sha);
    if (attempts.length === 0 && label?.by === "human") {
      attempts = all.filter((j) => j.rubricSha === all.at(-1)?.rubricSha);
    }
    return { taskId, rubric, agent, sha, label, rows, attempts };
  });
}

/**
 * Every judged item, those needing the human first, then working, queued and
 * labelled; the latest judged first within each. `heldOut` and `feedback` are of
 * the items' tasks, `costs` of the label tasks of their attempts.
 */
export function labellingItems(
  judged: readonly ItemAttempts[],
  input: {
    heldOut: ReadonlySet<string>;
    feedback: ReadonlyMap<string, FactRating | null>;
    costs: ReadonlyMap<string, number>;
  },
): LabellingItem[] {
  const items: LabellingItem[] = [];
  for (const { taskId, rubric, agent, sha, label, rows, attempts } of judged) {
    const job = attempts.reduce<ItemJob | null>(
      (latest, j) => (!latest || j.attempt > latest.attempt ? j : latest),
      null,
    );
    const { state, reason, error } = itemState({
      label,
      rubricSha: sha,
      heldOut: input.heldOut.has(taskId),
      job,
    });
    const costs = attempts.flatMap((j) => {
      const cost = input.costs.get(j.labelTaskId);
      return cost === undefined ? [] : [cost];
    });
    items.push({
      taskId,
      rubric,
      rubricSha: sha ?? "",
      agent,
      state,
      reason,
      labelTaskId: job?.labelTaskId ?? null,
      attempts: attempts.length,
      startedAt: state === "working" ? (job?.createdAt ?? null) : null,
      label: label && {
        verdict: label.verdict,
        by: label.by,
        at: label.at,
        rubricSha: label.rubricSha ?? null,
        model: label.model ?? null,
      },
      agentVerdict: job?.verdict ?? null,
      rationale: job?.rationale ?? null,
      evidence: job?.evidence ?? [],
      costUsd: costs.length === 0 ? null : costs.reduce((a, b) => a + b, 0),
      error,
      judges: rows.map((r) => ({
        rubricSha: r.rubricSha,
        judgeModel: r.judgeModel,
        verdict: r.verdict,
        reason: r.reason,
        at: r.at,
      })),
      feedback: input.feedback.get(taskId) ?? null,
      judgedAt: (rows.at(-1) as ItemJudgeRow).at,
    });
  }
  return items.sort(
    (a, b) =>
      RANK[a.state] - RANK[b.state] ||
      b.judgedAt.localeCompare(a.judgedAt) ||
      itemKey(a).localeCompare(itemKey(b)),
  );
}

/** The judge's and every labeller's own tasks are not items, so neither labels the other. */
export const labellable = <T extends { agent: string }>(
  judged: readonly T[],
  labellers: ReadonlySet<string>,
): T[] =>
  judged.filter((j) => j.agent !== JUDGE_AGENT && !labellers.has(j.agent));

/** The view of automatic labelling, as `GET /api/evals/labelling` gives it. */
export type LabellingView = {
  settings: LabellingSettings;
  today: { spentUsd: number; capUsd: number };
  counts: Record<LabellingState, number>;
  items: LabellingItem[];
};

export function labellingCounts(
  items: readonly LabellingItem[],
): LabellingView["counts"] {
  const counts: LabellingView["counts"] = {
    queued: 0,
    working: 0,
    labelled: 0,
    needs_human: 0,
    failed: 0,
  };
  for (const item of items) counts[item.state]++;
  return counts;
}

/** The page asked for of the items in `state`; at most `MAX_LABELLING_LIMIT` of them. */
export function labellingPage(
  items: readonly LabellingItem[],
  query: { state?: LabellingState; limit?: number; offset?: number },
): LabellingItem[] {
  const offset = query.offset ?? 0;
  const limit = Math.min(
    query.limit ?? DEFAULT_LABELLING_LIMIT,
    MAX_LABELLING_LIMIT,
  );
  return items
    .filter((i) => query.state === undefined || i.state === query.state)
    .slice(offset, offset + limit);
}

/** The queued items, the longest waiting first. */
export function dispatchable(items: readonly LabellingItem[]): LabellingItem[] {
  return items
    .filter((i) => i.state === "queued")
    .sort((a, b) => a.judgedAt.localeCompare(b.judgedAt));
}
