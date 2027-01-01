// `sample_tasks` (ADR 0168 §1): the tasks of a target, weighted to failure
// signals.

import { scopeOf } from "../../domain/model/scorecard.ts";
import {
  DEFAULT_SAMPLE,
  pickSignalTasks,
  type TaskSampleView,
} from "../../domain/model/task-sample.ts";
import type { FindTargetPort } from "../../ports/in/find-target.port.ts";
import type { SampleSignalTasksPort } from "../../ports/in/sample-signal-tasks.port.ts";
import type { ScorecardReader } from "../../ports/out/scorecard.reader.ts";
import { FindTargetQuery } from "../find-target/find-target.query.ts";
import type { SampleSignalTasksQuery } from "./sample-signal-tasks.query.ts";

export class SampleSignalTasksUseCase implements SampleSignalTasksPort {
  constructor(
    private readonly findTarget: FindTargetPort,
    private readonly facts: Pick<ScorecardReader, "facts">,
  ) {}

  execute({ target, since, n }: SampleSignalTasksQuery): TaskSampleView | null {
    if (this.findTarget.execute(new FindTargetQuery(target)) === null) {
      return null;
    }
    return pickSignalTasks(
      this.facts.facts(scopeOf(target), since),
      n ?? DEFAULT_SAMPLE,
    );
  }
}
