// The weekly sample (ADR 0162 §5): judges the picks and writes each grade as a
// row of no run (`case_id` "real"). `stale` judges the stale pairs alone,
// `since` the sample of that period alone; with neither, the last week's sample
// and then the stale pairs, under one cap.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import {
  capReached,
  EMPTY_SAMPLE,
  type ItemPick,
  leftForJudge,
  realRow,
  SAMPLE_MAX_ITEMS,
  SAMPLE_REQUESTER,
  type SampleReport,
  sampleSince,
  withGrade,
} from "../../domain/model/judge-sample.ts";
import { holdsGrade, WEEKLY_REQUESTER } from "../../domain/model/judge-week.ts";
import type { JudgeItemPort } from "../../ports/in/judge-item.port.ts";
import type { JudgeSamplePort } from "../../ports/in/judge-sample.port.ts";
import type { ListSamplePicksPort } from "../../ports/in/list-sample-picks.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import { ListSamplePicksQuery } from "../../queries/list-sample-picks/list-sample-picks.query.ts";
import { JudgeItemCommand } from "../judge-item/judge-item.command.ts";
import type { JudgeSampleCommand } from "./judge-sample.command.ts";

export class JudgeSampleUseCase implements JudgeSamplePort {
  constructor(
    private readonly listSamplePicks: ListSamplePicksPort,
    private readonly evalRuns: Pick<EvalRunRepository, "addResult">,
    private readonly judgedItems: Pick<JudgedItemReader, "realRows">,
    private readonly judgeItem: JudgeItemPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly ids: Pick<IdGenerator, "shortId">,
    /** Judge tasks running at once (ADR 0168 §7). */
    private readonly parallel: number,
  ) {}

  async execute({
    target,
    since: asked,
    stale: staleAlone,
    maxItems,
  }: JudgeSampleCommand): Promise<SampleReport> {
    const { picks } = this.listSamplePicks.execute(
      new ListSamplePicksQuery(
        sampleSince(asked, this.clock.now()),
        target,
        !staleAlone,
        staleAlone || asked === undefined,
      ),
    );
    return this.judgeAll(picks, maxItems ?? SAMPLE_MAX_ITEMS);
  }

  /** Judges the picks, up to `parallel` at a time, until a cap forbids one more. */
  private async judgeAll(
    picks: readonly ItemPick[],
    maxItems: number,
  ): Promise<SampleReport> {
    let report: SampleReport = { ...EMPTY_SAMPLE };
    let inflight = 0;
    let next = 0;
    let stopped = false;
    const waiting: (() => void)[] = [];
    const wake = () => {
      for (const w of waiting.splice(0)) w();
    };
    const worker = async () => {
      while (!stopped && next < picks.length) {
        const cap = capReached(report, inflight, maxItems);
        if (cap !== null) {
          // A running judge may yet free room: wait for one to answer.
          if (inflight === 0) {
            report = { ...report, [cap]: true };
            stopped = true;
            wake();
            return;
          }
          await new Promise<void>((resolve) => waiting.push(resolve));
          continue;
        }
        const pick = picks[next++] as ItemPick;
        inflight++;
        try {
          const grade = await this.judgeOne(
            pick,
            leftForJudge(report, inflight),
          );
          report = withGrade(report, grade);
        } finally {
          inflight--;
          wake();
        }
      }
    };
    const workers = Math.max(1, Math.floor(this.parallel));
    await Promise.all(Array.from({ length: workers }, worker));
    return report;
  }

  private async judgeOne({ task, rubric, dim }: ItemPick, leftUsd: number) {
    const g = await this.judgeItem.execute(
      new JudgeItemCommand(
        task.id,
        task.result,
        rubric,
        dim,
        SAMPLE_REQUESTER,
        leftUsd,
      ),
    );
    // A task of the weekly judging (ADR 0227) may have its row from it already.
    const written =
      g.heldBy?.requestedBy === WEEKLY_REQUESTER &&
      holdsGrade(this.judgedItems.realRows(), task.id, g);
    if (!written) {
      this.evalRuns.addResult(
        realRow(
          g,
          task.id,
          `er_${this.ids.shortId()}`,
          new Date(this.clock.now()).toISOString(),
        ),
      );
    }
    return g;
  }
}
