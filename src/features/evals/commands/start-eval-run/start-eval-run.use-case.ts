// Starts a suite run (ADR 0162 §2, §6): k trials of each case as real tasks to
// the target, one after another. The run id comes back at once; the trials go on
// behind `done`.
import type { ListPluginsPort } from "../../../../core/plugin/ports/in/list-plugins.port.ts";
import { ListPluginsQuery } from "../../../../core/plugin/queries/list-plugins/list-plugins.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { EvalRunRefusedError } from "../../domain/errors/eval-run-refused.error.ts";
import type { EvalCase } from "../../domain/model/case.ts";
import { type RunReport, runEndMessage } from "../../domain/model/run-end.ts";
import {
  casesOfRun,
  DEFAULT_RUN_BUDGET_USD,
  HELD_OUT_FROM_REF,
  noCasesReason,
  planRun,
  type RunSuite,
  runStatus,
  skippedTrial,
  startRefusal,
  trialResult,
} from "../../domain/model/run-plan.ts";
import { summarizeRun, type TrialRow } from "../../domain/model/run-summary.ts";
import type { RunTrialPort } from "../../ports/in/run-trial.port.ts";
import type {
  StartEvalRunPort,
  StartedEvalRun,
} from "../../ports/in/start-eval-run.port.ts";
import type { TellRunEndPort } from "../../ports/in/tell-run-end.port.ts";
import type { CaseRepository } from "../../ports/out/case.repository.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { EvalVersionGateway } from "../../ports/out/eval-version.gateway.ts";
import type { RunProcessGateway } from "../../ports/out/run-process.gateway.ts";
import { RunTrialCommand } from "../run-trial/run-trial.command.ts";
import { TellRunEndCommand } from "../tell-run-end/tell-run-end.command.ts";
import type { EvalRunRegistry } from "./eval-run.registry.ts";
import type { StartEvalRunCommand } from "./start-eval-run.command.ts";

/** One run as its trials go. */
type Run = {
  id: string;
  target: string;
  budgetUsd: number;
  cases: EvalCase[];
  planned: Record<string, number>;
  /** What the trials spent so far, so an error part way keeps the run row true. */
  spent: number;
};

export class StartEvalRunUseCase implements StartEvalRunPort {
  constructor(
    private readonly evalRuns: Pick<
      EvalRunRepository,
      "create" | "finish" | "addResult" | "addWait"
    >,
    private readonly versions: Pick<EvalVersionGateway, "version" | "casesAt">,
    private readonly cases: CaseRepository,
    private readonly listPlugins: ListPluginsPort,
    private readonly process: RunProcessGateway,
    private readonly registry: EvalRunRegistry,
    private readonly runTrial: RunTrialPort,
    private readonly tellRunEnd: TellRunEndPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly ids: Pick<IdGenerator, "shortId">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: StartEvalRunCommand): StartedEvalRun {
    const refusal = startRefusal(command);
    if (refusal !== null) throw new EvalRunRefusedError(refusal);
    const { target, ref, replyThread, createdBy } = command;
    const suite = (command.suite ?? "regression") as RunSuite;
    const { all, at } = this.readCases(target, suite, ref);
    const cases = casesOfRun(all, target, suite);
    if (cases.length === 0) {
      throw new EvalRunRefusedError(noCasesReason(target, suite, ref));
    }
    const runId = `e_${this.ids.shortId()}`;
    const { planned, kind, trials, ownerDir } = planRun(cases, command.trials);
    // A ref is a commit, so never dirty; the checkout is read at its HEAD.
    const version = at
      ? { sha: at.sha, tree: at.tree, dirty: false }
      : this.versions.version(ownerDir);
    // The row exists before the first await, so the id is real when it returns.
    // It commits with the wait: a run that cannot be waited for is not a run.
    this.unitOfWork.run(() => {
      this.evalRuns.create({
        id: runId,
        target,
        suite,
        kind,
        trials,
        createdBy,
        gitSha: version.sha,
        dirty: version.dirty,
        ...(ref !== undefined && { ref }),
        ...(version.tree != null && { tree: version.tree }),
        status: "running",
        costUsd: 0,
        startedAt: this.now(),
        endedAt: null,
        pid: this.process.pid,
        host: this.process.host,
      });
      // Until its end is told, the starter's task stays open (ADR 0198).
      if (replyThread !== undefined) {
        this.evalRuns.addWait({ runId, thread: replyThread, agent: createdBy });
      }
    });
    this.registry.add(runId);
    const run: Run = {
      id: runId,
      target,
      budgetUsd: command.budgetUsd ?? DEFAULT_RUN_BUDGET_USD,
      cases,
      planned,
      spent: 0,
    };
    const done = this.runTrials(run).catch((err: unknown) =>
      this.failed(run, err),
    );
    done
      .then(
        (report) => runEndMessage(report, { target, suite }),
        () =>
          `Eval run ${runId} of ${target} (${suite}) error: its end could not be recorded. Read it with get_eval_run ${runId}.`,
      )
      .then((message) => {
        this.registry.remove(runId);
        if (replyThread !== undefined) {
          this.tellRunEnd.execute(new TellRunEndCommand(runId, message));
        }
      })
      // The wait is kept, so the next start tells it.
      .catch(() => {});
    return { runId, done };
  }

  private readCases(target: string, suite: RunSuite, ref: string | undefined) {
    if (ref === undefined) {
      const { plugins } = this.listPlugins.execute(new ListPluginsQuery());
      return { all: this.cases.all(plugins), at: null };
    }
    if (suite === "holdout") throw new EvalRunRefusedError(HELD_OUT_FROM_REF);
    const found = this.versions.casesAt(ref, target);
    if ("error" in found) throw new EvalRunRefusedError(found.error);
    return { all: found.cases, at: found };
  }

  private async runTrials(run: Run): Promise<RunReport> {
    const { id: runId, budgetUsd } = run;
    const trials: TrialRow[] = [];
    const kept: RunReport["kept"] = [];
    const canceled = () => this.registry.get(runId)?.canceled === true;
    for (const c of run.cases) {
      const k = run.planned[c.id] as number;
      for (let trial = 1; trial <= k; trial++) {
        if (canceled() || run.spent >= budgetUsd) {
          this.evalRuns.addResult(
            trialResult(skippedTrial(c.id, trial, canceled(), budgetUsd), {
              id: `er_${this.ids.shortId()}`,
              runId,
              createdAt: this.now(),
            }),
          );
          trials.push({
            caseId: c.id,
            trial,
            verdict: "unknown",
            skipped: true,
            costUsd: 0,
          });
          continue;
        }
        const out = await this.runTrial.execute(
          new RunTrialCommand(
            runId,
            run.target,
            c,
            trial,
            budgetUsd - run.spent,
          ),
        );
        run.spent += out.costUsd;
        trials.push({
          caseId: c.id,
          trial,
          verdict: out.verdict,
          skipped: out.dropped === true,
          costUsd: out.costUsd,
        });
        if (out.kept) kept.push({ caseId: c.id, trial, path: out.kept });
      }
    }
    const summary = summarizeRun(trials, run.planned);
    const status = runStatus(canceled(), summary.skipped);
    this.evalRuns.finish(runId, {
      status,
      costUsd: run.spent,
      endedAt: this.now(),
    });
    return { runId, status, summary, kept, costUsd: run.spent };
  }

  private failed(run: Run, err: unknown): RunReport {
    const error = err instanceof Error ? err.message : String(err);
    this.evalRuns.finish(run.id, {
      status: "error",
      costUsd: run.spent,
      endedAt: this.now(),
    });
    return {
      runId: run.id,
      status: "error",
      summary: summarizeRun([], {}),
      kept: [],
      costUsd: run.spent,
      error,
    };
  }

  private now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
