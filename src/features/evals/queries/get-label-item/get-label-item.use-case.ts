// What `get_label_item` answers: the item the current task names, without how it
// was judged or rated and nothing of the task above it.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { HeldOutTaskError } from "../../domain/errors/held-out-task.error.ts";
import { LabellingRefusedError } from "../../domain/errors/labelling-refused.error.ts";
import { TraceOffsetError } from "../../domain/errors/trace-offset.error.ts";
import { isLabeller, tasksUnder } from "../../domain/model/eval-item.ts";
import { heldOut } from "../../domain/model/held-out.ts";
import {
  cutMiddle,
  MAX_ITEM_CHARS,
  trimItem,
} from "../../domain/model/judge.ts";
import { traceText } from "../../domain/model/task-trace.ts";
import type { GetLabelItemPort } from "../../ports/in/get-label-item.port.ts";
import type { GetTaskLabelItemPort } from "../../ports/in/get-task-label-item.port.ts";
import type { AgentWorktreeGateway } from "../../ports/out/agent-worktree.gateway.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import { GetTaskLabelItemQuery } from "../get-task-label-item/get-task-label-item.query.ts";
import type { GetLabelItemQuery } from "./get-label-item.query.ts";

export class GetLabelItemUseCase implements GetLabelItemPort {
  constructor(
    private readonly getTaskLabelItem: GetTaskLabelItemPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly findAgent: FindAgentPort,
    private readonly evalTasks: Pick<EvalTaskReader, "trajectory">,
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
    private readonly worktrees: Pick<AgentWorktreeGateway, "branch">,
  ) {}

  execute({ labelTaskId, taskId, offset, trimmed }: GetLabelItemQuery): string {
    const { item } = this.getTaskLabelItem.execute(
      new GetTaskLabelItemQuery(labelTaskId),
    );
    if (trimmed) return JSON.stringify(trimItem(item));

    const below = tasksUnder(
      item.taskId,
      (id) => this.listSubtasks.execute(new ListSubtasksQuery(id)),
      (agent) =>
        isLabeller(agent, this.findAgent.execute(new FindAgentQuery(agent))),
    );
    const target = taskId ?? item.taskId;
    if (target !== item.taskId && !below.some((t) => t.id === target)) {
      throw new LabellingRefusedError(
        `task ${target} is not the item's task or one under it`,
      );
    }
    const trace = this.trace(target, offset);
    if (target !== item.taskId || (offset ?? 0) > 0) return trace;
    return JSON.stringify({
      ...JSON.parse(trace),
      // The item's own text, which a result quote is checked against.
      input: cutMiddle(item.input, MAX_ITEM_CHARS),
      result: cutMiddle(item.result, MAX_ITEM_CHARS),
      rubric: item.rubric,
      descendants: below.map(({ id, agent, state }) => ({ id, agent, state })),
      branch: this.branchOf(item.taskId),
    });
  }

  /** The trace of one task, its steps numbered so evidence can name one of a trace with gaps. */
  private trace(id: string, offset: number | undefined): string {
    // The chain starts with the task itself.
    const chain = this.findTaskChain.execute(new FindTaskChainQuery(id));
    const task = chain[0];
    if (!task) throw new LabellingRefusedError(`no task ${id}`);
    const suiteOf = (run: string) => this.evalRuns.get(run)?.suite ?? null;
    if (heldOut(chain, suiteOf)) throw new HeldOutTaskError(id);
    const read = traceText(
      task,
      this.evalTasks.trajectory(task.thread).map((s, step) => ({ step, ...s })),
      offset,
    );
    if ("error" in read) throw new TraceOffsetError(read.error);
    return read.text;
  }

  /** The branch the task's agent worked on: its own, or the instance's; null when none can be named. */
  private branchOf(id: string): string | null {
    const task: Task | undefined = this.findTaskChain.execute(
      new FindTaskChainQuery(id),
    )[0];
    if (!task) return null;
    const spec = this.findAgent.execute(new FindAgentQuery(task.agent));
    return this.worktrees.branch(
      task.agent,
      spec?.kind === "instantiated" ? task.thread : undefined,
    );
  }
}
