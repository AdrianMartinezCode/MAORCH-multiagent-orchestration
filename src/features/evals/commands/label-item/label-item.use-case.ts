// Labels one named item now (L2), whatever the switch and the daily cap say.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { LabellingRefusedError } from "../../domain/errors/labelling-refused.error.ts";
import { isLabeller, parseItemRef } from "../../domain/model/eval-item.ts";
import { heldOut } from "../../domain/model/held-out.ts";
import {
  jobsOf,
  LABEL_CALLER,
  LABEL_TRIAL_CALLER,
  nextAttempt,
  workingJobs,
} from "../../domain/model/label-job.ts";
import type { GetEvalItemPort } from "../../ports/in/get-eval-item.port.ts";
import type { LabelItemPort } from "../../ports/in/label-item.port.ts";
import type { ListLabellingItemsPort } from "../../ports/in/list-labelling-items.port.ts";
import type { StartLabellingTaskPort } from "../../ports/in/start-labelling-task.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import { GetEvalItemQuery } from "../../queries/get-eval-item/get-eval-item.query.ts";
import { ListLabellingItemsQuery } from "../../queries/list-labelling-items/list-labelling-items.query.ts";
import { StartLabellingTaskCommand } from "../start-labelling-task/start-labelling-task.command.ts";
import type { LabelItemCommand } from "./label-item.command.ts";

export class LabelItemUseCase implements LabelItemPort {
  constructor(
    private readonly findAgent: FindAgentPort,
    private readonly getEvalItem: GetEvalItemPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
    private readonly labelJobs: Pick<LabelJobRepository, "settings" | "list">,
    private readonly listLabellingItems: ListLabellingItemsPort,
    private readonly startLabellingTask: StartLabellingTaskPort,
  ) {}

  execute({ ref, trial, agent }: LabelItemCommand): { taskId: string } {
    const spec = this.findAgent.execute(new FindAgentQuery(agent));
    if (!isLabeller(agent, spec)) {
      throw new LabellingRefusedError(`agent ${agent} is no labeller`);
    }
    const parsed = parseItemRef(ref);
    if ("error" in parsed) throw new LabellingRefusedError(parsed.error);
    // Refuses an unknown task or rubric, and the judge's and labellers' tasks.
    this.getEvalItem.execute(new GetEvalItemQuery(ref));
    const { taskId, rubric } = parsed;
    const chain = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    if (heldOut(chain, (id) => this.evalRuns.get(id)?.suite ?? null)) {
      throw new LabellingRefusedError(
        `task ${taskId} belongs to a held-out run: not labelled`,
      );
    }
    const { taskUsd } = this.labelJobs.settings();
    if (trial) {
      return this.startLabellingTask.execute(
        new StartLabellingTaskCommand(
          taskId,
          rubric,
          agent,
          LABEL_TRIAL_CALLER,
          taskUsd,
        ),
      );
    }

    const { items } = this.listLabellingItems.execute(
      new ListLabellingItemsQuery({ rubric, limit: "all" }),
    );
    const item = items.find((i) => i.taskId === taskId);
    if (!item) throw new LabellingRefusedError(`${ref} is not a judged item`);
    if (item.label?.by === "human") {
      throw new LabellingRefusedError(`${ref} has a human label`);
    }
    const jobs = jobsOf(this.labelJobs.list(), { taskId, rubric });
    // A current label keeps the item `labelled` during a relabel: ask the jobs.
    if (workingJobs(jobs).length > 0) {
      throw new LabellingRefusedError(`${ref} is already being labelled`);
    }
    return this.startLabellingTask.execute(
      new StartLabellingTaskCommand(
        taskId,
        rubric,
        agent,
        LABEL_CALLER,
        taskUsd,
        {
          rubricSha: item.rubricSha,
          attempt: nextAttempt(jobs, item.rubricSha),
        },
      ),
    );
  }
}
