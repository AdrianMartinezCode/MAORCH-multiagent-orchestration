import type { AgentSpec } from "../../../agent/domain/model/agent-spec.ts";
import type { ListAgentSpecsPort } from "../../../agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../../../agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { isActiveStatus } from "../../../message/domain/model/message.ts";
import type { ListThreadMessagesPort } from "../../../message/ports/in/list-thread-messages.port.ts";
import { ListThreadMessagesQuery } from "../../../message/queries/list-thread-messages/list-thread-messages.query.ts";
import { workspaceOf } from "../../../task/domain/model/task-workspace.ts";
import type { FindThreadTaskPort } from "../../../task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import { listedInstances } from "../../domain/model/instance-order.ts";
import type {
  ListedInstances,
  WorktreeFolder,
} from "../../domain/model/worktree-instance.ts";
import type { CheckKeptAfterTimeoutPort } from "../../ports/in/check-kept-after-timeout.port.ts";
import type { ListWorktreesPort } from "../../ports/in/list-worktrees.port.ts";
import type { WorktreeReader } from "../../ports/out/worktree.reader.ts";
import { CheckKeptAfterTimeoutQuery } from "../check-kept-after-timeout/check-kept-after-timeout.query.ts";
import type { ListWorktreesQuery } from "./list-worktrees.query.ts";

/** Instances read with git at a time; each runs one git process at a time. */
const GIT_AT_ONCE = 4;

/** Runs at most `slots` of the works given to it at a time. */
function atMost(slots: number) {
  let free = slots;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (free > 0) free--;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await work();
    } finally {
      // The slot goes straight to the next in line.
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

export class ListWorktreesUseCase implements ListWorktreesPort {
  /** Shared by every query, so that two page loads do not double the limit. */
  private readonly withGit = atMost(GIT_AT_ONCE);

  constructor(
    private readonly worktrees: WorktreeReader,
    /** Core's agents and each plugin's (ADR 0154). */
    private readonly listSpecs: ListAgentSpecsPort,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly listThreadMessages: ListThreadMessagesPort,
    private readonly checkKeptAfterTimeout: CheckKeptAfterTimeoutPort,
  ) {}

  async execute({ agent }: ListWorktreesQuery): Promise<ListedInstances> {
    // A broken agent.md is left out: its instances show with an unknown workspace.
    const specs = new Map<string, AgentSpec>(
      this.listSpecs
        .execute(new ListAgentSpecsQuery())
        .map((spec) => [spec.id, spec]),
    );
    const all = this.worktrees.instances();
    const chosen = agent ? all.filter((w) => w.agent === agent) : all;
    // Everything from the database is read before the first wait, so the list
    // is of one moment.
    const listed = listedInstances(chosen.map((w) => this.work(w))).map(
      ({ lastMessageAt: _, ...w }) => {
        // The task's repo when it named one (ADR 0073), else the agent's default.
        const spec = specs.get(w.agent);
        const workspace = spec
          ? (workspaceOf(
              this.findThreadTask.execute(new FindThreadTaskQuery(w.thread)),
              spec,
            )?.repo ?? null)
          : null;
        const kept = this.checkKeptAfterTimeout.execute(
          new CheckKeptAfterTimeoutQuery(w.thread),
        );
        return { ...w, workspace, kept };
      },
    );
    return {
      instances: await Promise.all(
        listed.map((w) =>
          this.withGit(async () => {
            const { head, dirty } = await this.worktrees.state(w.path);
            // Both the worktree's HEAD and its branch: a detached or switched
            // HEAD holds commits the branch does not.
            const ahead =
              w.workspace === null || head === null
                ? null
                : await this.worktrees.ahead(w.workspace, head, w.branch);
            return { ...w, ahead, dirty };
          }),
        ),
      ),
      total: chosen.length,
    };
  }

  /** The work its thread has: what the order is decided from. */
  private work(w: WorktreeFolder) {
    const messages = this.listThreadMessages.execute(
      new ListThreadMessagesQuery(w.thread),
    );
    const mine = messages.filter((m) => m.to === w.agent);
    return {
      ...w,
      pending: mine.filter((m) => isActiveStatus(m.status)).length,
      running: mine.some((m) => m.status === "claimed"),
      lastMessageAt: messages.reduce<string | null>(
        (last, m) =>
          last === null || m.createdAt > last ? m.createdAt : last,
        null,
      ),
    };
  }
}
