import type { EvalResult, RealJudgeRow } from "../domain/model/eval-result.ts";
import type { EvalRun, EvalRunWait } from "../domain/model/eval-run.ts";
import type { Finding } from "../domain/model/finding.ts";
import type { TrajectoryStep } from "../domain/model/judge.ts";
import type {
  JudgedItem,
  SampleCandidate,
} from "../domain/model/judged-item.ts";
import type {
  Label,
  LabelEvidence,
  ResolvedLabel,
} from "../domain/model/label.ts";
import type {
  LabelJob,
  LabelJobState,
  LabellingSettings,
} from "../domain/model/label-job.ts";
import type {
  Proposal,
  ProposalOutcome,
  ProposalStatus,
} from "../domain/model/proposal.ts";
import type {
  Report,
  ReportClose,
  ReportKind,
  ReportSeverity,
  ReportStatus,
  ReportVerdict,
} from "../domain/model/report.ts";
import type {
  FactRating,
  SampledGrade,
  ScorecardFact,
  ScorecardScope,
  TaskCounts,
} from "../domain/model/scorecard-fact.ts";

export {
  REPORT_KINDS,
  REPORT_SEVERITIES,
  REPORT_VERDICTS,
} from "../domain/model/report.ts";
export type {
  EvalResult as ResultRecord,
  EvalRun as RunRecord,
  EvalRunWait as RunWait,
  FactRating,
  Finding as FindingRecord,
  JudgedItem,
  Label as LabelRecord,
  LabelEvidence,
  LabelJob,
  LabelJobState,
  LabellingSettings,
  Proposal as ProposalRecord,
  ProposalOutcome,
  ProposalStatus,
  RealJudgeRow,
  Report as ReportRecord,
  ReportClose,
  ReportKind,
  ReportSeverity,
  ReportStatus,
  ReportVerdict,
  ResolvedLabel,
  SampleCandidate,
  SampledGrade,
  ScorecardFact,
  ScorecardScope,
  TaskCounts,
};

type RunRecord = EvalRun;
type RunWait = EvalRunWait;
type ResultRecord = EvalResult;
type LabelRecord = Label;
type FindingRecord = Finding;
type ProposalRecord = Proposal;
type ReportRecord = Report;

export interface EvalsStore {
  createRun(run: RunRecord): void;
  finishRun(
    id: string,
    end: { status: string; costUsd: number; endedAt: string },
  ): void;
  /** Every run whose status is still `running`. */
  runningRuns(): RunRecord[];
  /** Marks a run `interrupted`: its process died before it finished. */
  interruptRun(id: string, endedAt: string): void;
  getRun(id: string): RunRecord | null;
  /** Records that the run's end is to be told in a thread. */
  addRunWait(wait: RunWait): void;
  /** Removes and returns the run's wait; null when it was told already or never asked for. */
  takeRunWait(runId: string): RunWait | null;
  /** The waits not told yet, of one thread or of all. */
  runWaits(thread?: string): RunWait[];
  /** Runs, newest first, of one target or of all. */
  listRuns(target?: string): RunRecord[];
  addResult(result: ResultRecord): void;
  /**
   * The latest pass or fail row of this grader (`judge:<rubric>@<sha>`) on this
   * task, by this model, for a result with this hash; null when none. An
   * `unknown` row is never a hit.
   */
  cachedVerdict(
    grader: string,
    taskId: string,
    judgeModel: string,
    resultHash: string,
  ): ResultRecord | null;
  /** A run's results, by trial then dimension. */
  results(runId: string): ResultRecord[];
  /**
   * The counts of one trial's task: its own, or with every subtask under it
   * when `tree` (a team's trial).
   */
  taskCounts(taskId: string, tree: boolean): TaskCounts;
  /**
   * The scored tasks of `scope`, oldest first, created at or after `since`
   * when given. A task in `eval_results` is left out, and a team's tree with
   * it. `evalTasks` is `evalTaskIds()` when the caller has it already.
   */
  scorecardFacts(
    scope: ScorecardScope,
    since?: string,
    evalTasks?: readonly string[],
  ): ScorecardFact[];
  /** Every task of an eval run, with all tasks below it: the ones no scorecard counts. */
  evalTaskIds(): string[];
  /**
   * Completed tasks created at or after `since`, oldest first, that the weekly
   * sampler may judge: none requested by an eval run, none of `eval-judge`.
   * `target` is an agent id or `team:<id>`.
   */
  sampleTasks(since: string, target?: string): SampleCandidate[];
  /** Every judge row of a real task, oldest first. */
  realJudgeRows(): RealJudgeRow[];
  /**
   * The latest judge row of each real task, dimension, rubric version and model
   * (rows of no run), for the tasks of `scope` created at or after `since`.
   */
  sampledGrades(scope: ScorecardScope, since?: string): SampledGrade[];
  /** Writes a label; the same task, rubric and labeller replace the earlier one. */
  addLabel(label: LabelRecord): void;
  /**
   * The resolved label of each task and rubric (of one rubric when named).
   * Feedback counts for `overall` only, read now and never copied: good is
   * pass, bad is fail, mixed has no label.
   */
  labels(rubric?: string): ResolvedLabel[];
  labellingSettings(): LabellingSettings;
  /** Changes the fields given and returns the settings now. */
  setLabellingSettings(patch: Partial<LabellingSettings>): LabellingSettings;
  /** Every labelling attempt, oldest first. */
  labelJobs(): LabelJob[];
  /** Throws when the task, rubric, version and attempt already have a job. */
  insertLabelJob(job: LabelJob): void;
  updateLabelJob(
    id: string,
    patch: Partial<
      Pick<
        LabelJob,
        | "state"
        | "verdict"
        | "rationale"
        | "evidence"
        | "error"
        | "model"
        | "endedAt"
      >
    >,
  ): void;
  /** The job whose labelling task is `labelTaskId`, or null. */
  labelJobByTask(labelTaskId: string): LabelJob | null;
  /** What the tasks requested by `evals:label` cost, created at or after `sinceIso`. */
  /**
   * What the labelling tasks made since then count against the daily cap: their
   * cost, and at least the budget of one that failed or was canceled.
   */
  labellingSpend(sinceIso: string): number;
  /**
   * The latest judge row of each task, rubric, rubric version and model
   * (`eval_results` where the grader is `judge:<rubric>@<sha>`), oldest first.
   */
  judgedItems(filter: { rubric?: string; taskId?: string }): JudgedItem[];
  /** The task's rating, as the scorecard reads it: the requester's, else the latest. */
  taskRating(taskId: string): FactRating | null;
  taskExists(taskId: string): boolean;
  /**
   * The tool calls of a task's thread with the gate's decision on each, oldest
   * first (the audit rows the Gate view reads, ADR 0153); turn checks are left out.
   */
  trajectory(thread: string): TrajectoryStep[];
  addFinding(finding: FindingRecord): void;
  /** Findings, newest first; `since` is an ISO time, `limit` caps the list. */
  findings(filter: {
    target?: string;
    label?: string;
    since?: string;
    limit?: number;
  }): FindingRecord[];
  addProposal(proposal: ProposalRecord): void;
  getProposal(id: string): ProposalRecord | null;
  /** Sets the status, the run that decided it and the outcome text. */
  setProposalOutcome(id: string, outcome: ProposalOutcome): void;
  /** Proposals, newest first. */
  listProposals(filter?: {
    target?: string;
    status?: ProposalStatus;
  }): ProposalRecord[];
  addReport(report: ReportRecord): void;
  getReport(id: string): ReportRecord | null;
  /** Reports, newest first; `limit` caps the list. */
  reports(filter: {
    target?: string;
    status?: ReportStatus;
    reporter?: string;
    limit?: number;
  }): ReportRecord[];
  /** The reports on `target` made at or after `since` (an ISO time), oldest first. */
  reportsSince(target: string, since: string): ReportRecord[];
  /** The reports an agent filed from one task, oldest first. */
  reportsFromTask(taskId: string): ReportRecord[];
  /**
   * The investigation task of a report still investigating on `target` whose
   * task has not ended; null when none.
   */
  openInvestigation(target: string): string | null;
  /**
   * Moves the reports on `target` still investigating under a task that has
   * ended to `taskId`; answers their ids, oldest first.
   */
  relinkStale(target: string, taskId: string): string[];
  /** Links reports to an investigation task and marks them investigating. */
  setInvestigation(ids: string[], taskId: string): void;
  /**
   * Closes the report and every other open or investigating report that shares
   * its investigation task; answers the ids it closed, oldest first.
   */
  closeReports(id: string, close: ReportClose): string[];
  /** A report with this signal key was made at or after `since` (an ISO time). */
  signalSeen(signal: string, since: string): boolean;
  /**
   * Who requested the root of the task's tree; null when the task does not
   * exist. A tree of an eval trial has a requester `evals:<run>`.
   */
  rootRequester(taskId: string): string | null;
  /** Writes what the team concluded from a run (`eval_runs.conclusions`). */
  setConclusions(runId: string, text: string): void;
  /** When each run started and what it cost, oldest first, from `since` (an ISO time) on. */
  runCosts(since?: string): { startedAt: string; costUsd: number }[];
}

// The nine repositories the store also carries: named here so every program
// that reads this file sees them, whatever else it imports.
export type { EvalsRepository } from "./out/evals.repository.ts";

/** What code that reads evals data takes: the evals repository, under the name callers use. */
export type EvalsRepos = { readonly evals: EvalsStore };

// The feature adds its repository to the store port; core never names it.
declare module "../../../ports/store/store.ts" {
  interface FeatureRepositories extends EvalsRepos {}
}
