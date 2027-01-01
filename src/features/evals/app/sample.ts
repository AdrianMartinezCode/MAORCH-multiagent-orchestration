// The weekly sample (ADR 0162 §5): reads the candidates, judges the picks and
// writes each grade. What is picked and under which caps is in
// domain/model/judge-sample.ts.
import type { Clock } from "../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../core/shared/id.generator.ts";
import {
  type ItemPick,
  judgeUnderCaps,
  mergePicks,
  periodPicks,
  SAMPLE_MAX_ITEMS,
  SAMPLE_REQUESTER,
  type SampleReport,
  sampleSince,
  stalePicks,
} from "../domain/model/judge-sample.ts";
import type { Profile } from "../domain/model/profile.ts";
import type { EvalsStore } from "../ports/store.ts";
import { isLabeller } from "./item.ts";
import { type JudgeDeps, judgeItem } from "./judge.ts";

export {
  PER_TARGET,
  pickSample,
  SAMPLE_CAP_USD,
  SAMPLE_MAX_ITEMS,
  SAMPLE_REQUESTER,
  type SampleReport,
  type SampleTask,
} from "../domain/model/judge-sample.ts";

export type SampleDeps = JudgeDeps & {
  store: JudgeDeps["store"] &
    Pick<EvalsStore, "addResult" | "sampleTasks" | "realJudgeRows">;
  clock: Pick<Clock, "now">;
  ids: Pick<IdGenerator, "shortId">;
  /** The eval profile of an agent; null when it has none. */
  profile: (agent: string) => Profile | null;
  /** Whether the agent is a labeller (`isLabeller`); by its id alone without it. */
  labeller?: (agent: string) => boolean;
  /** Judge tasks running at once; one by default (ADR 0168 §7). */
  parallel?: number;
};

/**
 * Judges real tasks. `stale` judges the stale pairs alone, `since` the sample
 * of that period alone; with neither, the last week's sample and then the stale
 * pairs, under one cap. It makes at most `maxItems` judge tasks. Each grade is
 * a row of no run (`case_id` "real").
 */
export async function judgeSample(
  deps: SampleDeps,
  opts: {
    target?: string;
    since?: string;
    stale?: boolean;
    maxItems?: number;
  } = {},
): Promise<SampleReport> {
  const since = sampleSince(opts.since, deps.clock.now());
  const labeller = (agent: string) =>
    deps.labeller?.(agent) ?? isLabeller(agent, null);
  const period = opts.stale
    ? []
    : periodPicks(
        deps.store.sampleTasks(since, opts.target),
        since,
        deps.profile,
        labeller,
      );
  const stale =
    opts.stale || opts.since === undefined
      ? stalePicks(
          deps.store.realJudgeRows(),
          () => deps.store.sampleTasks("", opts.target),
          labeller,
          (rubric) => deps.judge.rubric(rubric)?.sha ?? null,
        )
      : [];

  const judgeOne = async ({ task, rubric, dim }: ItemPick, leftUsd: number) => {
    const g = await judgeItem(deps, {
      taskId: task.id,
      result: task.result,
      rubric,
      dim,
      requestedBy: SAMPLE_REQUESTER,
      leftUsd,
    });
    deps.store.addResult({
      id: `er_${deps.ids.shortId()}`,
      runId: null,
      caseId: "real",
      trial: 0,
      taskId: task.id,
      dimension: g.dim,
      verdict: g.verdict,
      value: g.value ?? null,
      grader: g.grader,
      reason: g.reason,
      createdAt: new Date(deps.clock.now()).toISOString(),
      judgeModel: g.judgeModel,
      resultHash: g.resultHash,
    });
    return g;
  };

  return judgeUnderCaps(
    mergePicks(period, stale),
    {
      ...(deps.parallel !== undefined && { parallel: deps.parallel }),
      maxItems: opts.maxItems ?? SAMPLE_MAX_ITEMS,
    },
    judgeOne,
  );
}
