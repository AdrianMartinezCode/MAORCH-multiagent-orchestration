import { describe, expect, it } from "vitest";
import { CheckSignalsCommand } from "../../../src/features/evals/commands/check-signals/check-signals.command.ts";
import { CheckSignalsUseCase } from "../../../src/features/evals/commands/check-signals/check-signals.use-case.ts";
import type { OpenReportCommand } from "../../../src/features/evals/commands/open-report/open-report.command.ts";
import { TooManyReportsError } from "../../../src/features/evals/domain/errors/too-many-reports.error.ts";
import type { EvalRun } from "../../../src/features/evals/domain/model/eval-run.ts";
import type {
  OpenedReport,
  Report,
} from "../../../src/features/evals/domain/model/report.ts";
import type { ScorecardsView } from "../../../src/features/evals/domain/model/scorecard.ts";
import { buildScorecard } from "../../../src/features/evals/domain/model/scorecard.ts";
import type { GetScorecardsQuery } from "../../../src/features/evals/queries/get-scorecards/get-scorecards.query.ts";
import { aResult, aRun, FakeEvalRuns, FakeUseCase } from "./fakes.ts";
import { aReport, FakeReports } from "./report-fakes.ts";
import { aFact, aProfile, FakeFacts } from "./scorecard-fakes.ts";

const NOW = Date.parse("2026-03-18T12:00:00.000Z");
const WEEK_AGO = "2026-03-11T12:00:00.000Z";
const SIX_WEEKS_AGO = "2026-02-04T12:00:00.000Z";
const TODAY = "2026-03-18T01:00:00.000Z";
const CAP = "the signal check starts at most 3 investigations a day";

const badTasks = () => [
  aFact({ id: "t_1", rating: "bad" }),
  aFact({ id: "t_2", rating: "bad" }),
];

class SignalReports extends FakeReports {
  readonly seenAsked: [string, string][] = [];
  readonly seen = new Set<string>();

  signalSeen(signal: string, since: string): boolean {
    this.seenAsked.push([signal, since]);
    return this.seen.has(signal);
  }
}

type Setup = {
  targets?: string[];
  /** Targets with two bad ratings, so a signal each; every target by default. */
  troubled?: string[];
  reports?: Report[];
  runs?: FakeEvalRuns;
  open?: (command: OpenReportCommand) => OpenedReport;
};

const opened =
  (outcome: OpenedReport["outcome"]) =>
  (command: OpenReportCommand): OpenedReport => ({
    report: aReport({ id: `rp_${command.report.target}` }),
    outcome,
  });

function setup({
  targets = ["a"],
  troubled = targets,
  reports = [],
  runs = new FakeEvalRuns(),
  open = opened("opened"),
}: Setup = {}) {
  const scorecards = new FakeUseCase<GetScorecardsQuery, ScorecardsView>(
    () => ({
      since: SIX_WEEKS_AGO,
      bucket: "week",
      scorecards: targets.map((t) => buildScorecard(t, aProfile(), [])),
      errors: [],
    }),
  );
  const facts = new FakeFacts(
    Object.fromEntries(troubled.map((t) => [t, badTasks()])),
  );
  const store = new SignalReports(reports);
  const openReport = new FakeUseCase<OpenReportCommand, OpenedReport>(open);
  const useCase = new CheckSignalsUseCase(
    scorecards,
    facts,
    runs,
    store,
    openReport,
  );
  const check = () => useCase.execute(new CheckSignalsCommand(NOW));
  const refusals = () => openReport.asked.map((c) => c.investigationRefusal);
  return { scorecards, facts, store, openReport, check, refusals };
}

const aDoneRun = (id: string, over: Partial<EvalRun> = {}) =>
  aRun({ id, status: "completed", endedAt: TODAY, ...over });

describe("CheckSignalsUseCase", () => {
  it("asks once for six weeks of scorecards with no version markers", () => {
    const { scorecards, check } = setup({ troubled: [] });
    expect(check()).toEqual([]);
    expect(scorecards.asked).toEqual([
      { request: { since: SIX_WEEKS_AGO }, histories: "none" },
    ]);
  });

  it("reads the last 7 days of each target with the eval task ids", () => {
    const { facts, check } = setup({
      targets: ["a", "team:dev"],
      troubled: [],
    });
    check();
    expect(facts.factsAsked).toEqual([
      [{ kind: "agent", id: "a" }, WEEK_AGO, ["t_eval"]],
      [{ kind: "team", id: "dev" }, WEEK_AGO, ["t_eval"]],
    ]);
  });

  it("opens a system report for a signal and answers the reports made", () => {
    const { openReport, check } = setup();
    expect(check()).toEqual([aReport({ id: "rp_a" })]);
    expect(openReport.asked).toHaveLength(1);
    expect(openReport.asked[0]?.report).toEqual({
      target: "a",
      tasks: ["t_1", "t_2"],
      kind: "suspicious",
      what: "2 tasks of a were rated bad in the last 7 days.",
      expected: "Tasks of this agent are rated good or mixed.",
      reporter: "system",
      signal: "bad:a:2026-03-16",
    });
    expect(openReport.asked[0]?.investigationRefusal).toBeUndefined();
  });

  it("skips a signal reported in the last 7 days", () => {
    const { store, openReport, check } = setup();
    store.seen.add("bad:a:2026-03-16");
    expect(check()).toEqual([]);
    expect(store.seenAsked).toEqual([["bad:a:2026-03-16", WEEK_AGO]]);
    expect(openReport.asked).toEqual([]);
  });

  it("compares the two latest completed regression runs of a target", () => {
    const runs = new FakeEvalRuns(
      aDoneRun("e_running", { status: "running", endedAt: null }),
      aDoneRun("e_other", { suite: "capability" }),
      aDoneRun("e_new"),
      aDoneRun("e_old"),
    );
    runs.addResult(aResult({ runId: "e_new", verdict: "fail" }));
    runs.addResult(aResult({ id: "er_2", runId: "e_old", verdict: "pass" }));
    const { openReport, check } = setup({
      targets: ["worker"],
      troubled: [],
      runs,
    });
    check();
    expect(openReport.asked.map((c) => c.report.signal)).toEqual([
      "flip:c1:e_new",
    ]);
  });

  it("refuses an investigation after 3 were started by the check", () => {
    const { check, refusals } = setup({
      targets: ["a", "b", "c", "d"],
      open: opened("investigating"),
    });
    expect(check()).toHaveLength(4);
    expect(refusals()).toEqual([undefined, undefined, undefined, CAP]);
  });

  it("counts the distinct investigations of the system's reports of today", () => {
    const { store, check, refusals } = setup({
      targets: ["a", "b", "c"],
      reports: [
        aReport({ id: "rp_1", createdAt: TODAY, investigationTask: "t_x" }),
        aReport({ id: "rp_2", createdAt: TODAY, investigationTask: "t_x" }),
        aReport({ id: "rp_3", createdAt: TODAY }),
        aReport({
          id: "rp_4",
          createdAt: "2026-03-17T23:59:59.000Z",
          investigationTask: "t_y",
        }),
      ],
      open: opened("investigating"),
    });
    check();
    expect(store.listed).toContainEqual({ reporter: "system" });
    expect(refusals()).toEqual([undefined, undefined, CAP]);
  });

  it("does not count a report that started no investigation", () => {
    const { check, refusals } = setup({
      targets: ["a", "b", "c", "d"],
      open: opened("joined"),
    });
    check();
    expect(refusals()).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("goes on to the next signal when a report is refused with a domain error", () => {
    const { check } = setup({
      targets: ["a", "b"],
      open: (command) => {
        if (command.report.target === "a") throw new TooManyReportsError("t_1");
        return opened("opened")(command);
      },
    });
    expect(check()).toEqual([aReport({ id: "rp_b" })]);
  });

  it("throws any other error of opening a report", () => {
    const { check } = setup({
      open: () => {
        throw new Error("disk full");
      },
    });
    expect(check).toThrow("disk full");
  });
});
