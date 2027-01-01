// A task's trace for the evals team's error analysis (ADR 0162 §6). A held-out
// run's task is refused before any of it is read (ADR 0167).
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { HeldOutTaskError } from "../../domain/errors/held-out-task.error.ts";
import { TraceOffsetError } from "../../domain/errors/trace-offset.error.ts";
import { heldOut } from "../../domain/model/held-out.ts";
import { traceText } from "../../domain/model/task-trace.ts";
import type { GetTaskTracePort } from "../../ports/in/get-task-trace.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { GetTaskTraceQuery } from "./get-task-trace.query.ts";

export class GetTaskTraceUseCase implements GetTaskTracePort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly evalTasks: Pick<EvalTaskReader, "trajectory">,
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
  ) {}

  execute({ taskId, offset }: GetTaskTraceQuery): string | null {
    // The chain starts with the task itself.
    const chain = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    const task = chain[0];
    if (!task) return null;
    if (heldOut(chain, (id) => this.evalRuns.get(id)?.suite ?? null)) {
      throw new HeldOutTaskError(taskId);
    }
    const read = traceText(
      task,
      this.evalTasks.trajectory(task.thread),
      offset,
    );
    if ("error" in read) throw new TraceOffsetError(read.error);
    return read.text;
  }
}
