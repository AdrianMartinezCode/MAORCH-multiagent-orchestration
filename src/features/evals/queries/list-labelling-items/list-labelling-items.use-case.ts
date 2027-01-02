// The view of automatic labelling (L2): every judged item with its state, the
// counts, the settings and what today's labelling has cost.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { isLabeller, JUDGE_AGENT } from "../../domain/model/eval-item.ts";
import {
  type LabellingItem,
  type LabellingView,
  labellable,
  labellingCounts,
  labellingItems,
  labellingPage,
  withAttempts,
} from "../../domain/model/labelling-item.ts";
import { startOfDay } from "../../domain/model/utc-day.ts";
import type { GetJudgingStatusPort } from "../../ports/in/get-judging-status.port.ts";
import type { IsHeldOutPort } from "../../ports/in/is-held-out.port.ts";
import type { ListLabellingItemsPort } from "../../ports/in/list-labelling-items.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import { GetJudgingStatusQuery } from "../get-judging-status/get-judging-status.query.ts";
import { IsHeldOutQuery } from "../is-held-out/is-held-out.query.ts";
import type { ListLabellingItemsQuery } from "./list-labelling-items.query.ts";

export class ListLabellingItemsUseCase implements ListLabellingItemsPort {
  constructor(
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judgedItems: Pick<JudgedItemReader, "items">,
    private readonly labelJobs: Pick<
      LabelJobRepository,
      "list" | "settings" | "spend"
    >,
    private readonly rubrics: RubricRepository,
    private readonly evalTasks: Pick<EvalTaskReader, "rating">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly isHeldOut: IsHeldOutPort,
    private readonly findAgent: FindAgentPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly getJudgingStatus: GetJudgingStatusPort,
  ) {}

  execute({ filter }: ListLabellingItemsQuery): LabellingView {
    const { rubric, state, limit, offset } = filter;
    const all = this.allItems(rubric);
    const settings = this.labelJobs.settings();
    // The whole list is what labelling itself asks for: no week is counted.
    const judging =
      limit === "all"
        ? undefined
        : this.getJudgingStatus.execute(new GetJudgingStatusQuery());
    return {
      settings,
      today: {
        spentUsd: this.labelJobs.spend(startOfDay(this.clock.now())),
        capUsd: settings.dailyUsd,
      },
      counts: labellingCounts(all),
      items:
        limit === "all"
          ? all.filter((i) => state === undefined || i.state === state)
          : labellingPage(all, {
              ...(state !== undefined && { state }),
              ...(limit !== undefined && { limit }),
              ...(offset !== undefined && { offset }),
            }),
      ...(judging && { judging }),
    };
  }

  /** Every item, of one rubric when asked; each thing it needs is read once. */
  private allItems(rubric: string | undefined): LabellingItem[] {
    const judged = this.judgedItems.items(
      rubric === undefined ? {} : { rubric },
    );
    const agents = new Set(judged.map((j) => j.agent));
    agents.delete(JUDGE_AGENT);
    const labellers = new Set(
      [...agents].filter((agent) =>
        isLabeller(agent, this.findAgent.execute(new FindAgentQuery(agent))),
      ),
    );
    const listed = labellable(judged, labellers);
    const shas = new Map<string, string>();
    for (const name of new Set(listed.map((j) => j.rubric))) {
      const sha = this.rubrics.find(name)?.sha;
      if (sha !== undefined) shas.set(name, sha);
    }
    const grouped = withAttempts({
      judged: listed,
      labels: this.labels.list(rubric),
      jobs: this.labelJobs.list(),
      shas,
    });
    const tasks = [...new Set(grouped.map((i) => i.taskId))];
    const costs = new Map<string, number>();
    for (const { labelTaskId } of grouped.flatMap((i) => i.attempts)) {
      const cost = this.findTaskChain.execute(
        new FindTaskChainQuery(labelTaskId),
      )[0]?.costUsd;
      if (cost !== undefined) costs.set(labelTaskId, cost);
    }
    return labellingItems(grouped, {
      heldOut: new Set(
        tasks.filter((id) => this.isHeldOut.execute(new IsHeldOutQuery(id))),
      ),
      feedback: new Map(tasks.map((id) => [id, this.evalTasks.rating(id)])),
      costs,
    });
  }
}
