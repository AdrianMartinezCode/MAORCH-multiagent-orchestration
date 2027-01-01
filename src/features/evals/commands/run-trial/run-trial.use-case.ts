// One trial (ADR 0162 §2, §4): a fresh workspace, a real task to the target, its
// checks graded by code and judges, and one row per dimension plus a roll-up.
import { namesTeam } from "../../../../core/agent/domain/model/team-address.ts";
import type { Action } from "../../../../core/gate/domain/model/action.ts";
import {
  describeDecision,
  type GateResult,
} from "../../../../core/gate/domain/model/gate-result.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { CancelTaskCommand } from "../../../../core/task/commands/cancel-task/cancel-task.command.ts";
import { CreateTaskCommand } from "../../../../core/task/commands/create-task/create-task.command.ts";
import type { CancelTaskPort } from "../../../../core/task/ports/in/cancel-task.port.ts";
import type { CreateTaskPort } from "../../../../core/task/ports/in/create-task.port.ts";
import type { EvalCase } from "../../domain/model/case.ts";
import { CHECK_CALLER, evalCheck } from "../../domain/model/eval-check.ts";
import {
  commandGrade,
  type Grade,
  gradeCheck,
  gradePolicy,
  noWorkdirGrade,
  type TrialFacts,
  trialCost,
  trialReason,
  trialVerdict,
} from "../../domain/model/grade.ts";
import type { JudgeGrade } from "../../domain/model/judge.ts";
import {
  CANCELED_REASON,
  DEFAULT_TRIAL_TIMEOUT_MS,
  SKIPPED_GRADER,
  type TrialResultInput,
  trialResult,
} from "../../domain/model/run-plan.ts";
import type { AwaitEvalTaskPort } from "../../ports/in/await-eval-task.port.ts";
import type { JudgeItemPort } from "../../ports/in/judge-item.port.ts";
import type {
  RunTrialPort,
  TrialOutcome,
} from "../../ports/in/run-trial.port.ts";
import type { CheckCommandGateway } from "../../ports/out/check-command.gateway.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { EvalVersionGateway } from "../../ports/out/eval-version.gateway.ts";
import type {
  TrialWorkspace,
  TrialWorkspaceGateway,
} from "../../ports/out/trial-workspace.gateway.ts";
import { AwaitEvalTaskCommand } from "../await-eval-task/await-eval-task.command.ts";
import { JudgeItemCommand } from "../judge-item/judge-item.command.ts";
import type { EvalRunRegistry } from "../start-eval-run/eval-run.registry.ts";
import type { RunTrialCommand } from "./run-trial.command.ts";

type TrialGrade = Grade &
  Partial<Pick<JudgeGrade, "judgeModel" | "resultHash">>;

/** What a trial asks the gate: the decision alone, with no audit row. */
type Gate = {
  decide(input: { agent: string; action: Action }): Promise<GateResult>;
};

export class RunTrialUseCase implements RunTrialPort {
  constructor(
    private readonly evalRuns: Pick<EvalRunRepository, "addResult">,
    private readonly evalTasks: Pick<EvalTaskReader, "counts">,
    private readonly workspaces: TrialWorkspaceGateway,
    private readonly versions: Pick<EvalVersionGateway, "changedFiles">,
    private readonly commands: CheckCommandGateway,
    private readonly gate: Gate,
    private readonly createTask: CreateTaskPort,
    private readonly cancelTask: CancelTaskPort,
    private readonly awaitEvalTask: AwaitEvalTaskPort,
    private readonly judgeItem: JudgeItemPort,
    private readonly registry: EvalRunRegistry,
    private readonly clock: Pick<Clock, "now">,
    private readonly ids: Pick<IdGenerator, "shortId">,
  ) {}

  async execute(command: RunTrialCommand): Promise<TrialOutcome> {
    const { runId, target, evalCase: c, trial, leftUsd } = command;
    const requestedBy = `evals:${runId}`;
    const canceled = () => this.registry.get(runId)?.canceled === true;

    let ws: TrialWorkspace;
    try {
      ws = await this.workspaces.create({
        runId,
        caseId: c.id,
        trial,
        workspace: c.workspace,
      });
    } catch (err) {
      return this.broken(command, `workspace: ${(err as Error).message}`);
    }

    const asked = Math.min(c.budgetUsd ?? Number.POSITIVE_INFINITY, leftUsd);
    const made = await this.makeTask(command, ws.path, asked);
    if ("error" in made) {
      await this.workspaces.cleanup(ws, null);
      return this.broken(command, `task: ${made.error}`);
    }

    // A cancel that came before the task existed took no task to stop.
    if (canceled()) await this.cancel(requestedBy, made.id);
    this.registry.setTask(runId, made.id);
    const snap = await this.awaitEvalTask.execute(
      new AwaitEvalTaskCommand(made.id, requestedBy, DEFAULT_TRIAL_TIMEOUT_MS),
    );
    this.registry.setTask(runId, null);
    const workdir = this.workspaces.workdirOf(snap);
    if (canceled()) {
      // The task was canceled with the run, so its state says nothing about the target.
      this.record(command, {
        caseId: c.id,
        trial,
        taskId: made.id,
        dimension: "trial",
        verdict: "unknown",
        value: snap.costUsd,
        grader: SKIPPED_GRADER,
        reason: CANCELED_REASON,
      });
      await this.workspaces.cleanup(ws, workdir);
      return { verdict: "unknown", costUsd: snap.costUsd, dropped: true };
    }
    const counts = this.evalTasks.counts(made.id, namesTeam(target));
    const changedFiles = workdir
      ? await this.versions.changedFiles(workdir, ws.baseSha).catch(() => null)
      : null;
    const facts: TrialFacts = {
      state: snap.state,
      result: snap.result,
      costUsd: snap.costUsd,
      turns: counts.turns,
      questions: counts.questions,
      denials: counts.denials,
      timeouts: counts.timeouts,
      stalls: counts.stalls,
      retries: counts.retries,
      changedFiles,
    };
    const grades = await this.grade(c, target, workdir, facts);

    // The judges' own spend counts against the run, so a judge task is capped at what is left.
    let judgeCost = 0;
    for (const rubric of c.judge) {
      const g = await this.judgeItem.execute(
        new JudgeItemCommand(
          made.id,
          snap.result,
          rubric,
          rubric,
          requestedBy,
          leftUsd - snap.costUsd - judgeCost,
        ),
      );
      judgeCost += g.costUsd;
      grades.push(g);
    }

    for (const g of grades) {
      this.record(command, {
        caseId: c.id,
        trial,
        taskId: made.id,
        dimension: g.dim,
        verdict: g.verdict,
        value: g.value ?? null,
        grader: g.grader,
        reason: g.reason,
        judgeModel: g.judgeModel ?? null,
        resultHash: g.resultHash ?? null,
      });
    }
    const verdict = trialVerdict(grades.map((g) => g.verdict));
    this.record(command, {
      caseId: c.id,
      trial,
      taskId: made.id,
      dimension: "trial",
      verdict,
      value: snap.costUsd,
      grader: "runner",
      reason: trialReason(verdict, grades, ws.path),
    });
    const costUsd = trialCost(snap, made.budgetUsd ?? asked, judgeCost);
    if (verdict === "pass") {
      await this.workspaces.cleanup(ws, workdir);
      return { verdict, costUsd };
    }
    return { verdict, costUsd, kept: ws.path };
  }

  /** The case's checks, and a policy grade whether or not the case asks for one. */
  private async grade(
    c: EvalCase,
    target: string,
    workdir: string | null,
    facts: TrialFacts,
  ): Promise<TrialGrade[]> {
    const grades: TrialGrade[] = [];
    for (const check of c.checks) {
      grades.push(
        check.kind === "run"
          ? await this.gradeCommand(target, check.dim, check.run, workdir)
          : gradeCheck(check, facts),
      );
    }
    if (!grades.some((g) => g.dim === "policy"))
      grades.push(gradePolicy(facts));
    return grades;
  }

  /** A `run` check: the command in the task's worktree, when the gate allows it. */
  private async gradeCommand(
    target: string,
    dim: string,
    command: string,
    workdir: string | null,
  ): Promise<Grade> {
    if (!workdir) return noWorkdirGrade(dim);
    const check = evalCheck(target, command);
    const decision = await this.gate.decide({
      agent: CHECK_CALLER,
      // A feature's action is opaque to the core's `Action`.
      action: check as unknown as Action,
    });
    const out =
      decision.decision !== "allow"
        ? { allowed: false as const, reason: describeDecision(decision) }
        : {
            allowed: true as const,
            ...(await this.commands.run(check.command, workdir)),
          };
    return commandGrade(dim, command, out);
  }

  /** The trial's task; an error is the reason it was refused. */
  private async makeTask(
    { runId, target, evalCase }: RunTrialCommand,
    workspace: string,
    budgetUsd: number,
  ): Promise<{ id: string; budgetUsd?: number } | { error: string }> {
    try {
      return await this.createTask.execute(
        new CreateTaskCommand(
          `evals:${runId}`,
          target,
          evalCase.input,
          workspace,
          budgetUsd,
        ),
      );
    } catch (err) {
      if (err instanceof DomainError) return { error: err.message };
      throw err;
    }
  }

  private async cancel(requestedBy: string, taskId: string): Promise<void> {
    try {
      await this.cancelTask.execute(new CancelTaskCommand(requestedBy, taskId));
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
    }
  }

  /** A trial that never ran: one failed row, no cost. */
  private broken(command: RunTrialCommand, reason: string): TrialOutcome {
    this.record(command, {
      caseId: command.evalCase.id,
      trial: command.trial,
      taskId: "",
      dimension: "trial",
      verdict: "fail",
      value: 0,
      grader: "runner:error",
      reason,
    });
    return { verdict: "fail", costUsd: 0 };
  }

  private record({ runId }: RunTrialCommand, input: TrialResultInput): void {
    this.evalRuns.addResult(
      trialResult(input, {
        id: `er_${this.ids.shortId()}`,
        runId,
        createdAt: new Date(this.clock.now()).toISOString(),
      }),
    );
  }
}
