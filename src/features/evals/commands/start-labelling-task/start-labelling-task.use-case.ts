// A labelling task and its job (L2). Like a report's investigation, the task is
// an op applied here: only the server makes it, and the labeller accepts no
// caller's `create_task`. The job is inserted in the transaction of its task, so
// a restart neither loses an item nor makes a second task.
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import { workspaceRefusal } from "../../../../core/agent/domain/model/task-workspace.ts";
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { PluginRoot } from "../../../../core/plugin/domain/model/plugin-root.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ApplyTaskChangesCommand } from "../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { NoLabellerError } from "../../domain/errors/no-labeller.error.ts";
import {
  labelBudget,
  labellingInput,
  NO_WORKSPACE,
} from "../../domain/model/label-job.ts";
import type { StartLabellingTaskPort } from "../../ports/in/start-labelling-task.port.ts";
import type { AgentWorktreeGateway } from "../../ports/out/agent-worktree.gateway.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import type { LabellingWorkspaceGateway } from "../../ports/out/labelling-workspace.gateway.ts";
import type { StartLabellingTaskCommand } from "./start-labelling-task.command.ts";

export class StartLabellingTaskUseCase implements StartLabellingTaskPort {
  constructor(
    private readonly findAgent: FindAgentPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly workspaces: LabellingWorkspaceGateway,
    private readonly worktrees: Pick<AgentWorktreeGateway, "projectPath">,
    private readonly projectRoot: PluginRoot,
    private readonly labelJobs: Pick<LabelJobRepository, "insert" | "update">,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly ids: Pick<IdGenerator, "uuid" | "taskId">,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: StartLabellingTaskCommand): { taskId: string } {
    const { taskId, rubric, agent, caller, taskUsd, job } = command;
    const spec = this.findAgent.execute(new FindAgentQuery(agent));
    if (!spec) throw new NoLabellerError(agent);
    const id = this.ids.taskId();
    const workspace = this.workspaceFor(spec, taskId);
    const { queued } = this.unitOfWork.run(() => {
      if (job) {
        const at = new Date(this.clock.now()).toISOString();
        if (job.retries !== undefined) {
          this.labelJobs.update(job.retries, { state: "retried", endedAt: at });
        }
        this.labelJobs.insert({
          id: this.ids.uuid(),
          taskId,
          rubric,
          rubricSha: job.rubricSha,
          attempt: job.attempt,
          labelTaskId: id,
          state: "working",
          verdict: null,
          rationale: null,
          evidence: [],
          error: null,
          model: null,
          createdAt: at,
          endedAt: null,
        });
      }
      return this.applyTaskChanges.execute(
        new ApplyTaskChangesCommand([
          {
            op: "create",
            id,
            agent,
            input: labellingInput(taskId, rubric),
            requestedBy: caller,
            budgetUsd: labelBudget(spec.maxBudgetUsd, taskUsd),
            workspace,
          },
        ]),
      );
    });
    for (const message of queued) {
      this.events.publish({ type: "message_queued", message });
    }
    return { taskId: id };
  }

  /** The judged task's repo, else its agent's default, as the labeller's workspace. */
  private workspaceFor(labeller: AgentSpec, taskId: string): string {
    const judged = this.findTaskChain.execute(
      new FindTaskChainQuery(taskId),
    )[0];
    const path =
      judged?.workspace ??
      (judged
        ? this.findAgent.execute(new FindAgentQuery(judged.agent))?.workspace
        : undefined);
    if (!path) return NO_WORKSPACE;
    const root = this.projectRoot.repoDir;
    const made =
      workspaceRefusal(labeller, path) === null
        ? this.workspaces.repoTop(root, path)
        : null;
    // A repo that is gone is kept as named: it must not fail the labelling.
    return (
      (made && "workspace" in made && made.workspace) ||
      this.worktrees.projectPath(root, path)
    );
  }
}
