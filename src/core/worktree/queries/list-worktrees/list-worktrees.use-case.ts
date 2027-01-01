import type { AgentSpec } from "../../../agent/domain/model/agent-spec.ts";
import type { ListAgentSpecsPort } from "../../../agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../../../agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { isActiveStatus } from "../../../message/domain/model/message.ts";
import type { ListThreadMessagesPort } from "../../../message/ports/in/list-thread-messages.port.ts";
import { ListThreadMessagesQuery } from "../../../message/queries/list-thread-messages/list-thread-messages.query.ts";
import { workspaceOf } from "../../../task/domain/model/task-workspace.ts";
import type { FindThreadTaskPort } from "../../../task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import type { WorktreeInstance } from "../../domain/model/worktree-instance.ts";
import type { CheckKeptAfterTimeoutPort } from "../../ports/in/check-kept-after-timeout.port.ts";
import type { ListWorktreesPort } from "../../ports/in/list-worktrees.port.ts";
import type { WorktreeReader } from "../../ports/out/worktree.reader.ts";
import { CheckKeptAfterTimeoutQuery } from "../check-kept-after-timeout/check-kept-after-timeout.query.ts";
import type { ListWorktreesQuery } from "./list-worktrees.query.ts";

export class ListWorktreesUseCase implements ListWorktreesPort {
  constructor(
    private readonly worktrees: WorktreeReader,
    /** Core's agents and each plugin's (ADR 0154). */
    private readonly listSpecs: ListAgentSpecsPort,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly listThreadMessages: ListThreadMessagesPort,
    private readonly checkKeptAfterTimeout: CheckKeptAfterTimeoutPort,
  ) {}

  execute({ agent }: ListWorktreesQuery): WorktreeInstance[] {
    // A broken agent.md is left out: its instances show with an unknown workspace.
    const specs = new Map<string, AgentSpec>(
      this.listSpecs
        .execute(new ListAgentSpecsQuery())
        .map((spec) => [spec.id, spec]),
    );
    const all = this.worktrees.instances();
    const chosen = agent ? all.filter((w) => w.agent === agent) : all;
    return chosen.map((w) => {
      // The task's repo when it named one (ADR 0073), else the agent's default.
      const spec = specs.get(w.agent);
      const workspace = spec
        ? (workspaceOf(
            this.findThreadTask.execute(new FindThreadTaskQuery(w.thread)),
            spec,
          )?.repo ?? null)
        : null;
      const { head, dirty } = this.worktrees.state(w.path);
      // Both the worktree's HEAD and its branch: a detached or switched HEAD
      // holds commits the branch does not.
      const ahead =
        workspace === null || head === null
          ? null
          : this.worktrees.ahead(workspace, head, w.branch);
      const mine = this.listThreadMessages
        .execute(new ListThreadMessagesQuery(w.thread))
        .filter((m) => m.to === w.agent);
      return {
        ...w,
        ahead,
        dirty,
        pending: mine.filter((m) => isActiveStatus(m.status)).length,
        running: mine.some((m) => m.status === "claimed"),
        workspace,
        kept: this.checkKeptAfterTimeout.execute(
          new CheckKeptAfterTimeoutQuery(w.thread),
        ),
      };
    });
  }
}
