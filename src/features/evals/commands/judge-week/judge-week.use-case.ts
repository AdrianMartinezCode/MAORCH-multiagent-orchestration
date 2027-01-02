// Weekly judging (ADR 0227): while automatic labelling is on, judges the last
// full ISO week, one item a call. How far the week is follows from the stored
// judge rows and tasks, so a restart goes on where it was; only a finished week
// is stored.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import {
  JUDGE_NO_BUDGET,
  JUDGE_TASK_FAILED,
  type JudgeGrade,
} from "../../domain/model/judge.ts";
import { realRow } from "../../domain/model/judge-sample.ts";
import {
  countWeek,
  lastFullWeek,
  nextWeekItem,
  WEEKLY_CAP_USD,
  WEEKLY_REQUESTER,
  type WeekItem,
  weekCapReached,
} from "../../domain/model/judge-week.ts";
import type { JudgeItemPort } from "../../ports/in/judge-item.port.ts";
import type { JudgeWeekPort } from "../../ports/in/judge-week.port.ts";
import type { ListWeekItemsPort } from "../../ports/in/list-week-items.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { JudgeTaskReader } from "../../ports/out/judge-task.reader.ts";
import type { JudgeWeekRepository } from "../../ports/out/judge-week.repository.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import { ListWeekItemsQuery } from "../../queries/list-week-items/list-week-items.query.ts";
import { JudgeItemCommand } from "../judge-item/judge-item.command.ts";
import type { JudgeWeekCommand } from "./judge-week.command.ts";

export class JudgeWeekUseCase implements JudgeWeekPort {
  private running = false;

  constructor(
    private readonly labelJobs: Pick<LabelJobRepository, "settings">,
    private readonly judgeWeeks: JudgeWeekRepository,
    private readonly judgeTasks: Pick<JudgeTaskReader, "spend">,
    private readonly listWeekItems: ListWeekItemsPort,
    private readonly judgedItems: Pick<JudgedItemReader, "realRows">,
    private readonly judgeItem: JudgeItemPort,
    private readonly evalRuns: Pick<EvalRunRepository, "addResult">,
    private readonly clock: Pick<Clock, "now">,
    private readonly ids: Pick<IdGenerator, "shortId">,
  ) {}

  /** A call made while one is running returns at once. */
  async execute(_command: JudgeWeekCommand): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.step();
    } finally {
      this.running = false;
    }
  }

  private async step(): Promise<void> {
    if (!this.labelJobs.settings().enabled) return;
    const { week, since, until } = lastFullWeek(this.clock.now());
    if (this.judgeWeeks.find(week)) return;
    const items = this.listWeekItems.execute(
      new ListWeekItemsQuery(since, until),
    );
    const { spentUsd, openUsd } = this.judgeTasks.spend(
      WEEKLY_REQUESTER,
      until,
    );
    const next = nextWeekItem(items);
    if (!next || weekCapReached(spentUsd)) {
      this.judgeWeeks.add({
        week,
        finishedAt: this.now(),
        ...countWeek(items),
      });
      return;
    }
    await this.judge(next, spentUsd, weekCapReached(spentUsd + openUsd));
  }

  /** With `full`, the open tasks take the rest of the cap: none is started. */
  private async judge(
    { task, rubric, dim }: WeekItem,
    spentUsd: number,
    full: boolean,
  ): Promise<void> {
    const grade = await this.judgeItem.execute(
      new JudgeItemCommand(
        task.id,
        task.result,
        rubric,
        dim,
        WEEKLY_REQUESTER,
        WEEKLY_CAP_USD - spentUsd,
        full,
      ),
    );
    if (full && grade.reason === JUDGE_NO_BUDGET) return;
    if (this.written(task.id, grade)) return;
    this.evalRuns.addResult(
      realRow(grade, task.id, `er_${this.ids.shortId()}`, this.now()),
    );
  }

  /** A hand-made sample waiting on the same judge task may have written it. */
  private written(taskId: string, grade: JudgeGrade): boolean {
    const failedTask = grade.reason.startsWith(`${JUDGE_TASK_FAILED} `);
    return this.judgedItems
      .realRows()
      .some(
        (r) =>
          r.taskId === taskId &&
          r.grader === grade.grader &&
          (r.verdict !== "unknown" ||
            (failedTask && r.reason === grade.reason)),
      );
  }

  private now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
