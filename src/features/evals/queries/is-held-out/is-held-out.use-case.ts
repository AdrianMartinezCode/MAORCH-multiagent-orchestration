// Whether a task is a held-out run's (ADR 0167): every reader that hides one
// asks here.
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { heldOut, runsOfChain } from "../../domain/model/held-out.ts";
import type { IsHeldOutPort } from "../../ports/in/is-held-out.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { IsHeldOutQuery } from "./is-held-out.query.ts";

export class IsHeldOutUseCase implements IsHeldOutPort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
  ) {}

  execute({ taskId }: IsHeldOutQuery): boolean {
    const chain = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    const suites = new Map(
      runsOfChain(chain).map((id) => [
        id,
        this.evalRuns.get(id)?.suite ?? null,
      ]),
    );
    return heldOut(chain, suites);
  }
}
