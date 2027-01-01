// The view of automatic labelling (L2): every judged item with its state, the
// counts, the settings and what today's labelling has cost.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { isLabeller } from "../../domain/model/eval-item.ts";
import { heldOut } from "../../domain/model/held-out.ts";
import { startOfDay } from "../../domain/model/label-job.ts";
import {
  type LabellingView,
  labellable,
  labellingCounts,
  labellingItems,
  labellingPage,
} from "../../domain/model/labelling-item.ts";
import type { ListLabellingItemsPort } from "../../ports/in/list-labelling-items.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import type { ListLabellingItemsQuery } from "./list-labelling-items.query.ts";

const memo = <T>(read: (key: string) => T): ((key: string) => T) => {
  const seen = new Map<string, { value: T }>();
  return (key) => {
    const hit = seen.get(key) ?? { value: read(key) };
    seen.set(key, hit);
    return hit.value;
  };
};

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
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
    private readonly findAgent: FindAgentPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ filter }: ListLabellingItemsQuery): LabellingView {
    const { rubric, state, limit, offset } = filter;
    const chainOf = (id: string) =>
      this.findTaskChain.execute(new FindTaskChainQuery(id));
    const suiteOf = (id: string) => this.evalRuns.get(id)?.suite ?? null;
    const all = labellingItems({
      judged: labellable(
        this.judgedItems.items(rubric === undefined ? {} : { rubric }),
        (agent) =>
          isLabeller(agent, this.findAgent.execute(new FindAgentQuery(agent))),
      ),
      labels: this.labels.list(rubric),
      jobs: this.labelJobs.list(),
      rubricSha: memo((name) => this.rubrics.find(name)?.sha ?? null),
      heldOut: memo((id) => heldOut(chainOf(id), suiteOf)),
      feedback: memo((id) => this.evalTasks.rating(id)),
      cost: (id) => chainOf(id)[0]?.costUsd ?? null,
    });
    const settings = this.labelJobs.settings();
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
    };
  }
}
