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
  holdsGrade,
  lastFullWeek,
  leftToItsMaker,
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
    if (next) {
      // While a weekly task is open no other starts. It may be any pending
      // item's, so each is asked until the one that waits on it.
      const open = openUsd > 0;
      const startNone = open || weekCapReached(spentUsd);
      const leftUsd = WEEKLY_CAP_USD - spentUsd - openUsd;
      const asked = open ? items.filter((i) => i.state === "pending") : [next];
      for (const item of asked) {
        if (!(await this.judge(item, until, leftUsd, startNone))) return;
      }
      // At the cap the week ends once the next item has no verdict to take.
      if (open || !weekCapReached(spentUsd)) return;
    }
    this.judgeWeeks.add({ week, finishedAt: this.now(), ...countWeek(items) });
  }

  /**
   * With `startNone` no task is started. Answers true when that left the item
   * without a grade.
   */
  private async judge(
    { task, rubric, dim }: WeekItem,
    until: string,
    leftUsd: number,
    startNone: boolean,
  ): Promise<boolean> {
    const grade = await this.judgeItem.execute(
      new JudgeItemCommand(
        task.id,
        task.result,
        rubric,
        dim,
        WEEKLY_REQUESTER,
        leftUsd,
        startNone,
        until,
      ),
    );
    if (startNone && grade.reason === JUDGE_NO_BUDGET) return true;
    if (leftToItsMaker(grade, this.clock.now())) return false;
    if (this.written(task.id, grade, until)) return false;
    this.evalRuns.addResult(
      realRow(grade, task.id, `er_${this.ids.shortId()}`, this.now()),
    );
    return false;
  }

  /** A hand-made sample waiting on the same judge task may have written it. */
  private written(taskId: string, grade: JudgeGrade, until: string): boolean {
    const rows = this.judgedItems.realRows();
    const verdict = rows.some(
      (r) =>
        r.taskId === taskId &&
        r.grader === grade.grader &&
        r.verdict !== "unknown",
    );
    // A task never made has no name: its reason is the same at each try.
    if (verdict || grade.reason.startsWith(`${JUDGE_TASK_FAILED}:`)) {
      return verdict;
    }
    const later = rows.filter((r) => r.createdAt >= until);
    return holdsGrade(later, taskId, grade);
  }

  private now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
