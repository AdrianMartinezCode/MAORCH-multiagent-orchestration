// The item a judge reads (ADR 0162 §5): a task, its tool calls with the gate's
// decisions and the rubric.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { EvalItemRefusedError } from "../../domain/errors/eval-item-refused.error.ts";
import { buildItem, isLabeller } from "../../domain/model/eval-item.ts";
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
    const built = buildItem(
      {
        // The chain starts with the task itself.
        task: (id) =>
          this.findTaskChain.execute(new FindTaskChainQuery(id))[0] ?? null,
        trajectory: (thread) => this.evalTasks.trajectory(thread),
        rubric: (name) => {
          const r = this.rubrics.find(name);
          return r ? { name: r.name, sha: r.sha, text: r.text } : null;
        },
        labeller: (agent) =>
          isLabeller(
            agent,
            this.findAgent.execute(new FindAgentQuery(agent)),
          ),
      },
      ref,
    );
    if ("error" in built) throw new EvalItemRefusedError(built.error);
    return built.item;
  }
}
