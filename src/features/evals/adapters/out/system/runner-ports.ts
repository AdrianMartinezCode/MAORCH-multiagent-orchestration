// The runner's task and command ports over the real task service and gate
// (ADR 0162 §2, §4). A trial is a task created as `evals:<run>`; a case's
// command goes through the gate as `eval_check(Target, Cmd)` before it runs.

import { describeDecision } from "../../../../../core/gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../../../../../core/gate/ports/out/action.policy.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import { CancelTaskCommand } from "../../../../../core/task/commands/cancel-task/cancel-task.command.ts";
import { CreateTaskCommand } from "../../../../../core/task/commands/create-task/create-task.command.ts";
import { Task } from "../../../../../core/task/domain/model/task.ts";
import { WaitForTaskQuery } from "../../../../../core/task/queries/wait-for-task/wait-for-task.query.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import type { FeatureAction } from "../../../../types.ts";
import { evalCheck } from "../../../domain/model/eval-check.ts";
import type {
  CommandOutcome,
  EvalCommands,
  EvalTasks,
} from "../../../ports/runner.ts";
import { trialWorkdir } from "../git/git-trial-workspace.gateway.ts";
import { ShellCheckCommandGateway } from "../process/shell-check-command.gateway.ts";

/** How long one wait on a task lasts before the runner looks at the deadline again. */
const WAIT_SLICE_SECONDS = 20;

/** The service's reasons come as `RefusedError`; anything else is a bug and goes up. */
const reason = (err: unknown) => {
  if (err instanceof DomainError) return err.message;
  throw err;
};

export function evalTasks(deps: FeatureDeps, worktreesDir: string): EvalTasks {
  const requester = (id: string) => deps.store.tasks.get(id)?.requestedBy ?? "";
  return {
    async create(req) {
      try {
        const task = await deps.tasks.createTask.execute(
          new CreateTaskCommand(
            req.requestedBy,
            req.target,
            req.input,
            req.workspace,
            req.budgetUsd,
          ),
        );
        return {
          id: task.id,
          ...(task.budgetUsd !== undefined && { budgetUsd: task.budgetUsd }),
        };
      } catch (err) {
        return { error: reason(err) };
      }
    },

    async waitFinal(id, timeoutMs) {
      const deadline = deps.clock.now() + timeoutMs;
      const caller = requester(id);
      for (;;) {
        const left = Math.ceil((deadline - deps.clock.now()) / 1000);
        const task = await deps.tasks.waitForTask.execute(
          new WaitForTaskQuery(
            caller,
            id,
            Math.max(0, Math.min(WAIT_SLICE_SECONDS, left)),
          ),
        );
        if (Task.isFinal(task.state) || deps.clock.now() >= deadline) {
          return {
            state: task.state,
            result: task.result ?? null,
            costUsd: task.costUsd,
          };
        }
      }
    },

    async cancel(id) {
      try {
        await deps.tasks.cancelTask.execute(
          new CancelTaskCommand(requester(id), id),
        );
      } catch (err) {
        reason(err);
      }
    },

    workdir(id) {
      const task = deps.store.tasks.get(id);
      if (!task) return null;
      return trialWorkdir(worktreesDir, task);
    },
  };
}

/** The caller the gate sees for a case's commands; the rule reads its `evals:` prefix. */
const CHECK_CALLER = "evals:check";

export function evalCommands(gate: ActionPolicy): EvalCommands {
  const shell = new ShellCheckCommandGateway();
  return {
    async run(target, command, cwd): Promise<CommandOutcome> {
      const action = evalCheck(target, command) as unknown as FeatureAction;
      const decision = await gate.decide({ agent: CHECK_CALLER, action });
      if (decision.decision !== "allow") {
        return { allowed: false, reason: describeDecision(decision) };
      }
      const squashed = (action as unknown as { command: string }).command;
      return { allowed: true, ...(await shell.run(squashed, cwd)) };
    },
  };
}
