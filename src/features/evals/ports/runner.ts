// What the old suite runner (app/runner.ts) needs from outside (ADR 0162 §2,
// §4). The use cases ask the ports of ports/out/ and the task ports of core
// instead; this goes with app/.
import type { EvalItem } from "../domain/model/judge.ts";
import type { Rubric } from "../domain/model/rubric.ts";
import type { EvalVersionGateway } from "./out/eval-version.gateway.ts";
import type { TrialWorkspaceGateway } from "./out/trial-workspace.gateway.ts";

export type { TrialWorkspace } from "./out/trial-workspace.gateway.ts";

export type EvalWorkspaces = Pick<TrialWorkspaceGateway, "create" | "cleanup">;

export type CasesAt = EvalVersionGateway["casesAt"];

export type EvalGit = Pick<EvalVersionGateway, "version" | "changedFiles">;

export type TaskSnapshot = {
  state: string;
  result: string | null;
  costUsd: number;
};

export interface EvalTasks {
  /**
   * A task to `target` (`team:<id>` goes to the lead) as `requestedBy`, working
   * in `workspace`; `budgetUsd` caps it. The answer's `budgetUsd` is what the
   * task got (the target's own cap can be lower). An error is the reason the
   * task service refused.
   */
  create(req: {
    target: string;
    input: string;
    /** None for a native target such as the judge: it has no worktree. */
    workspace?: string;
    budgetUsd?: number;
    requestedBy: string;
  }): Promise<{ id: string; budgetUsd?: number } | { error: string }>;
  /** The task once it is final, or as it stands after `timeoutMs`. */
  waitFinal(id: string, timeoutMs: number): Promise<TaskSnapshot>;
  cancel(id: string): Promise<void>;
  /** The worktree the task's agent worked in, or null when it never ran. */
  workdir(id: string): string | null;
}

/** What the judge grader needs besides the task port: the rubrics and the judge's model. */
export interface EvalJudge {
  /** The rubric `name`, or null when no file has it. */
  rubric(name: string): Rubric | null;
  /** The model `eval-judge` runs on, by its name in config/models.json; a cache key. */
  model(): string;
  /** The item the judge reads, untrimmed, or why it cannot be built. */
  item(taskId: string, rubric: string): { item: EvalItem } | { error: string };
}

export type CommandOutcome =
  | { allowed: false; reason: string }
  | { allowed: true; exitCode: number | null; output: string };

export interface EvalCommands {
  /**
   * Asks the gate whether `command` may run for `target` (`eval_check`), and
   * runs it in `cwd` when it may. The output is the tail of what it printed.
   */
  run(target: string, command: string, cwd: string): Promise<CommandOutcome>;
}
