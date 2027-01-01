// Temporary: today's one-store names over the nine repositories and readers,
// for the callers that do not take those yet. It holds no SQL and goes, with
// ports/store.ts, once they all do.
import type Database from "better-sqlite3";
import type { DecisionReader } from "../../../../../core/gate/ports/out/decision.reader.ts";
import type { EvalsRepository } from "../../../ports/out/evals.repository.ts";
import type { EvalsStore } from "../../../ports/store.ts";
import { SqliteEvalRunRepository } from "./sqlite-eval-run.repository.ts";
import { SqliteEvalTaskReader } from "./sqlite-eval-task.reader.ts";
import { SqliteFindingRepository } from "./sqlite-finding.repository.ts";
import { SqliteJudgedItemReader } from "./sqlite-judged-item.reader.ts";
import { SqliteLabelRepository } from "./sqlite-label.repository.ts";
import { SqliteLabelJobRepository } from "./sqlite-label-job.repository.ts";
import { SqliteProposalRepository } from "./sqlite-proposal.repository.ts";
import { SqliteReportRepository } from "./sqlite-report.repository.ts";
import { SqliteScorecardReader } from "./sqlite-scorecard.reader.ts";

export { SCORECARD_FACTS_SQL } from "./sqlite-scorecard.reader.ts";

/** The nine repositories and readers over one database. */
export const sqliteEvalsRepository = (
  db: Database.Database,
  decisions: Pick<DecisionReader, "list">,
): EvalsRepository => ({
  evalRuns: new SqliteEvalRunRepository(db),
  evalLabels: new SqliteLabelRepository(db),
  labelJobs: new SqliteLabelJobRepository(db),
  evalFindings: new SqliteFindingRepository(db),
  evalProposals: new SqliteProposalRepository(db),
  evalReports: new SqliteReportRepository(db),
  scorecardFacts: new SqliteScorecardReader(db),
  judgedItems: new SqliteJudgedItemReader(db),
  evalTasks: new SqliteEvalTaskReader(db, decisions),
});

type Of<M extends keyof EvalsStore> = Parameters<EvalsStore[M]>;

export class SqliteEvals implements EvalsStore {
  private readonly to: EvalsRepository;

  constructor(db: Database.Database, decisions: Pick<DecisionReader, "list">) {
    this.to = sqliteEvalsRepository(db, decisions);
  }

  createRun(...a: Of<"createRun">) {
    this.to.evalRuns.create(...a);
  }
  finishRun(...a: Of<"finishRun">) {
    this.to.evalRuns.finish(...a);
  }
  runningRuns() {
    return this.to.evalRuns.running();
  }
  interruptRun(...a: Of<"interruptRun">) {
    this.to.evalRuns.interrupt(...a);
  }
  getRun(...a: Of<"getRun">) {
    return this.to.evalRuns.get(...a);
  }
  addRunWait(...a: Of<"addRunWait">) {
    this.to.evalRuns.addWait(...a);
  }
  takeRunWait(...a: Of<"takeRunWait">) {
    return this.to.evalRuns.takeWait(...a);
  }
  runWaits(...a: Of<"runWaits">) {
    return this.to.evalRuns.waits(...a);
  }
  listRuns(...a: Of<"listRuns">) {
    return this.to.evalRuns.list(...a);
  }
  addResult(...a: Of<"addResult">) {
    this.to.evalRuns.addResult(...a);
  }
  results(...a: Of<"results">) {
    return this.to.evalRuns.results(...a);
  }
  setConclusions(...a: Of<"setConclusions">) {
    this.to.evalRuns.setConclusions(...a);
  }
  runCosts(...a: Of<"runCosts">) {
    return this.to.evalRuns.costs(...a);
  }
  addLabel(...a: Of<"addLabel">) {
    this.to.evalLabels.add(...a);
  }
  labels(...a: Of<"labels">) {
    return this.to.evalLabels.list(...a);
  }
  labellingSettings() {
    return this.to.labelJobs.settings();
  }
  setLabellingSettings(...a: Of<"setLabellingSettings">) {
    return this.to.labelJobs.setSettings(...a);
  }
  labelJobs() {
    return this.to.labelJobs.list();
  }
  insertLabelJob(...a: Of<"insertLabelJob">) {
    this.to.labelJobs.insert(...a);
  }
  updateLabelJob(...a: Of<"updateLabelJob">) {
    this.to.labelJobs.update(...a);
  }
  labelJobByTask(...a: Of<"labelJobByTask">) {
    return this.to.labelJobs.byTask(...a);
  }
  labellingSpend(...a: Of<"labellingSpend">) {
    return this.to.labelJobs.spend(...a);
  }
  addFinding(...a: Of<"addFinding">) {
    this.to.evalFindings.add(...a);
  }
  findings(...a: Of<"findings">) {
    return this.to.evalFindings.list(...a);
  }
  addProposal(...a: Of<"addProposal">) {
    this.to.evalProposals.add(...a);
  }
  getProposal(...a: Of<"getProposal">) {
    return this.to.evalProposals.get(...a);
  }
  setProposalOutcome(...a: Of<"setProposalOutcome">) {
    this.to.evalProposals.setOutcome(...a);
  }
  listProposals(...a: Of<"listProposals">) {
    return this.to.evalProposals.list(...a);
  }
  addReport(...a: Of<"addReport">) {
    this.to.evalReports.add(...a);
  }
  getReport(...a: Of<"getReport">) {
    return this.to.evalReports.get(...a);
  }
  reports(...a: Of<"reports">) {
    return this.to.evalReports.list(...a);
  }
  reportsSince(...a: Of<"reportsSince">) {
    return this.to.evalReports.since(...a);
  }
  reportsFromTask(...a: Of<"reportsFromTask">) {
    return this.to.evalReports.fromTask(...a);
  }
  openInvestigation(...a: Of<"openInvestigation">) {
    return this.to.evalReports.openInvestigation(...a);
  }
  relinkStale(...a: Of<"relinkStale">) {
    return this.to.evalReports.relinkStale(...a);
  }
  setInvestigation(...a: Of<"setInvestigation">) {
    this.to.evalReports.setInvestigation(...a);
  }
  closeReports(...a: Of<"closeReports">) {
    return this.to.evalReports.close(...a);
  }
  signalSeen(...a: Of<"signalSeen">) {
    return this.to.evalReports.signalSeen(...a);
  }
  scorecardFacts(...a: Of<"scorecardFacts">) {
    return this.to.scorecardFacts.facts(...a);
  }
  evalTaskIds() {
    return this.to.scorecardFacts.evalTaskIds();
  }
  sampledGrades(...a: Of<"sampledGrades">) {
    return this.to.scorecardFacts.sampledGrades(...a);
  }
  judgedItems(...a: Of<"judgedItems">) {
    return this.to.judgedItems.items(...a);
  }
  sampleTasks(...a: Of<"sampleTasks">) {
    return this.to.judgedItems.candidates(...a);
  }
  cachedVerdict(...a: Of<"cachedVerdict">) {
    return this.to.judgedItems.cachedVerdict(...a);
  }
  realJudgeRows() {
    return this.to.judgedItems.realRows();
  }
  trajectory(...a: Of<"trajectory">) {
    return this.to.evalTasks.trajectory(...a);
  }
  taskCounts(...a: Of<"taskCounts">) {
    return this.to.evalTasks.counts(...a);
  }
  taskRating(...a: Of<"taskRating">) {
    return this.to.evalTasks.rating(...a);
  }
  taskExists(...a: Of<"taskExists">) {
    return this.to.evalTasks.exists(...a);
  }
  rootRequester(...a: Of<"rootRequester">) {
    return this.to.evalTasks.rootRequester(...a);
  }
}
