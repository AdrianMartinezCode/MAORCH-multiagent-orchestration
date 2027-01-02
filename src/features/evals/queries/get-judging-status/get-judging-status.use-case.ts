// Which week the weekly judging (ADR 0227) is on, or did last, and how far it is.
import type { Clock } from "../../../../core/shared/clock.ts";
import {
  countWeek,
  type JudgingStatus,
  lastFullWeek,
  storedStatus,
} from "../../domain/model/judge-week.ts";
import type { GetJudgingStatusPort } from "../../ports/in/get-judging-status.port.ts";
import type { ListWeekItemsPort } from "../../ports/in/list-week-items.port.ts";
import type { JudgeWeekRepository } from "../../ports/out/judge-week.repository.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import { ListWeekItemsQuery } from "../list-week-items/list-week-items.query.ts";
import type { GetJudgingStatusQuery } from "./get-judging-status.query.ts";

export class GetJudgingStatusUseCase implements GetJudgingStatusPort {
  constructor(
    private readonly labelJobs: Pick<LabelJobRepository, "settings">,
    private readonly judgeWeeks: JudgeWeekRepository,
    private readonly listWeekItems: ListWeekItemsPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(_query: GetJudgingStatusQuery): JudgingStatus {
    const { week, since, until, nextAt } = lastFullWeek(this.clock.now());
    const stored = this.judgeWeeks.find(week);
    if (stored) return storedStatus(stored, nextAt);
    if (!this.labelJobs.settings().enabled) {
      return storedStatus(this.judgeWeeks.latest(), nextAt);
    }
    const items = this.listWeekItems.execute(
      new ListWeekItemsQuery(since, until),
    );
    return {
      week,
      ...countWeek(items),
      finished: false,
      capped: false,
      nextAt,
    };
  }
}
