import type { GateResult } from "../../gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../../gate/ports/out/action.policy.ts";
import { GetThreadContextQuery } from "../../message/queries/get-thread-context/get-thread-context.query.ts";
import { Task } from "../../task/domain/model/task.ts";
import type { FindThreadTaskPort } from "../../task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../task/queries/find-thread-task/find-thread-task.query.ts";
import type { ThreadContextReads } from "../entity-use-cases.ts";
import type { DecideTurnCommand } from "./decide-turn.command.ts";
import type { DecideTurnPort } from "./decide-turn.port.ts";

/** What the gate is told of a turn: its thread, its task's budget, its team. */
export class DecideTurnUseCase implements DecideTurnPort {
  constructor(
    private readonly getThreadContext: ThreadContextReads["getThreadContext"],
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly gate: Pick<ActionPolicy, "decide">,
  ) {}

  execute({ message, spec }: DecideTurnCommand): Promise<GateResult> {
    return this.gate.decide({
      agent: spec.id,
      action: { kind: "turn" },
      spec,
      thread: this.getThreadContext.execute(new GetThreadContextQuery(message)),
      // A task that spent its budget runs no more turns (ADR 0067).
      ...(Task.overBudget(
        this.findThreadTask.execute(new FindThreadTaskQuery(message.thread)),
      ) && {
        task: { overBudget: true },
      }),
      ...(message.team && { team: message.team }),
    });
  }
}
