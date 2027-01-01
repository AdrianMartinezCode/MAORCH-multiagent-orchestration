// The item a judge reads (ADR 0162 §5): a task, its tool calls with the gate's
// decisions and the rubric.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { EvalItemRefusedError } from "../../domain/errors/eval-item-refused.error.ts";
import {
  buildItem,
  isLabeller,
  judgedTask,
  parseItemRef,
} from "../../domain/model/eval-item.ts";
import type { EvalItem } from "../../domain/model/judge.ts";
import type { GetEvalItemPort } from "../../ports/in/get-eval-item.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import type { GetEvalItemQuery } from "./get-eval-item.query.ts";

export class GetEvalItemUseCase implements GetEvalItemPort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly evalTasks: Pick<EvalTaskReader, "trajectory">,
    private readonly rubrics: RubricRepository,
    private readonly findAgent: FindAgentPort,
  ) {}

  execute({ ref }: GetEvalItemQuery): EvalItem {
    const parsed = parseItemRef(ref);
    if ("error" in parsed) throw new EvalItemRefusedError(parsed.error);
    // The chain starts with the task itself.
    const [task = null] = this.findTaskChain.execute(
      new FindTaskChainQuery(parsed.taskId),
    );
    const labeller =
      task !== null &&
      isLabeller(
        task.agent,
        this.findAgent.execute(new FindAgentQuery(task.agent)),
      );
    const judged = judgedTask(task, parsed.taskId, labeller);
    if ("error" in judged) throw new EvalItemRefusedError(judged.error);
    const rubric = this.rubrics.find(parsed.rubric);
    if (!rubric) {
      throw new EvalItemRefusedError(`no rubric ${parsed.rubric}`);
    }
    const { name, sha, text } = rubric;
    return buildItem(
      judged.task,
      { name, sha, text },
      this.evalTasks.trajectory(judged.task.thread),
    );
  }
}
