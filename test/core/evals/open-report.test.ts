import { describe, expect, it } from "vitest";
import { OpenReportCommand } from "../../../src/features/evals/commands/open-report/open-report.command.ts";
import { OpenReportUseCase } from "../../../src/features/evals/commands/open-report/open-report.use-case.ts";
import type { StartInvestigationCommand } from "../../../src/features/evals/commands/start-investigation/start-investigation.command.ts";
import { NoInvestigatorError } from "../../../src/features/evals/domain/errors/no-investigator.error.ts";
import { TooManyReportsError } from "../../../src/features/evals/domain/errors/too-many-reports.error.ts";
import { TrialNotReportableError } from "../../../src/features/evals/domain/errors/trial-not-reportable.error.ts";
import { UnknownEvidenceTaskError } from "../../../src/features/evals/domain/errors/unknown-evidence-task.error.ts";
import { UnknownReportTargetError } from "../../../src/features/evals/domain/errors/unknown-report-target.error.ts";
import type {
  Report,
  ReportInput,
} from "../../../src/features/evals/domain/model/report.ts";
import type { FindTargetPort } from "../../../src/features/evals/ports/in/find-target.port.ts";
import type { StartInvestigationPort } from "../../../src/features/evals/ports/in/start-investigation.port.ts";
import type { FindTargetQuery } from "../../../src/features/evals/queries/find-target/find-target.query.ts";
import { aMessage } from "../fakes/a-message.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import {
  aReport,
  FakeEvalTasks,
  FakeReports,
  SeqIds,
  TrackedUnitOfWork,
} from "./report-fakes.ts";

class KnowsWorker implements FindTargetPort {
  execute({ target }: FindTargetQuery) {
    return target === "worker" ? { target, lead: "boss" } : null;
  }
}

class Starter implements StartInvestigationPort {
  readonly started: string[] = [];
  failure: Error | null = null;

  execute({ report }: StartInvestigationCommand) {
    if (this.failure) throw this.failure;
    this.started.push(report.id);
    return { taskId: "t_inv", queued: [aMessage()] };
  }
}

function setup(rows: Report[] = []) {
  const reports = new FakeReports(rows);
  const starter = new Starter();
  const unitOfWork = new TrackedUnitOfWork();
  /** For each event: whether it was published inside the unit of work. */
  const published: boolean[] = [];
  const events = new RecordingEvents(() => published.push(unitOfWork.inside));
  const tasks = new FakeEvalTasks({ t_ok: "human", t_trial: "evals:r1" });
  const useCase = new OpenReportUseCase(
    reports,
    tasks,
    new KnowsWorker(),
    starter,
    new SeqIds(),
    new FakeClock(),
    unitOfWork,
    events,
  );
  const open = (over: Partial<ReportInput> = {}, refusal?: string) =>
    useCase.execute(
      new OpenReportCommand(
        {
          target: "worker",
          tasks: [],
          kind: "bug",
          what: "it broke",
          reporter: "human",
          ...over,
        },
        refusal,
      ),
    );
  return { reports, starter, open, events, published };
}

const threeFrom = (fromTask: string) =>
  ["rp_a", "rp_b", "rp_c"].map((id) => aReport({ id, fromTask }));

describe("OpenReportUseCase", () => {
  it("announces the investigation's message after the commit", () => {
    const { open, events, published } = setup();
    open();
    expect(events.emitted).toEqual([
      { type: "message_queued", message: aMessage() },
    ]);
    expect(published).toEqual([false]);
  });

  it("refuses a fourth report from one task, before the other checks", () => {
    const { open, reports } = setup(threeFrom("t_ok"));
    expect(() => open({ fromTask: "t_ok", target: "ghost" })).toThrow(
      TooManyReportsError,
    );
    expect(reports.rows).toHaveLength(3);
  });

  it("refuses an unknown target before looking at the tasks", () => {
    const { open, reports } = setup();
    expect(() => open({ target: "ghost", tasks: ["t_no"] })).toThrow(
      UnknownReportTargetError,
    );
    expect(reports.rows).toEqual([]);
  });

  it("refuses unknown and trial evidence tasks and a reporter in a trial", () => {
    const { open, reports } = setup();
    expect(() => open({ tasks: ["t_no"] })).toThrow(UnknownEvidenceTaskError);
    expect(() => open({ tasks: ["t_trial"] })).toThrow(
      new TrialNotReportableError("t_trial"),
    );
    expect(() => open({ fromTask: "t_trial" })).toThrow(
      new TrialNotReportableError(),
    );
    expect(reports.rows).toEqual([]);
  });

  it("joins the running investigation of the target", () => {
    const { open, reports, starter } = setup();
    reports.running = "t_running";
    const made = open({ kind: "other" });
    expect(made.outcome).toBe("joined");
    expect(made.report).toMatchObject({
      id: "rp_u1",
      status: "investigating",
      investigationTask: "t_running",
    });
    expect(starter.started).toEqual([]);
  });

  it("leaves a first doubt open", () => {
    const { open, starter } = setup();
    const made = open({ kind: "suspicious" });
    expect(made.outcome).toBe("opened");
    expect(made.report.status).toBe("open");
    expect(made.startError).toBeUndefined();
    expect(starter.started).toEqual([]);
  });

  it("starts an investigation for the second report of a week, taking the first along", () => {
    const { open, reports } = setup([aReport({ id: "rp_old" })]);
    const made = open({ kind: "other" });
    expect(made.outcome).toBe("investigating");
    expect(made.report.investigationTask).toBe("t_inv");
    expect(reports.get("rp_old")?.investigationTask).toBe("t_inv");
    expect(reports.relinked).toEqual([["worker", "t_inv"]]);
  });

  it("keeps the report open and says why when there is no investigator", () => {
    const { open, starter, reports } = setup();
    starter.failure = new NoInvestigatorError();
    const made = open();
    expect(made.outcome).toBe("opened");
    expect(made.startError).toBe(new NoInvestigatorError().message);
    expect(reports.rows.map((r) => r.status)).toEqual(["open"]);
    expect(reports.relinked).toEqual([]);
  });

  it("lets any other failure to start through", () => {
    const { open, starter } = setup();
    starter.failure = new Error("disk full");
    expect(() => open()).toThrow("disk full");
  });

  it("starts nothing under a refusal and answers its text only when one was due", () => {
    const { open, starter, reports } = setup();
    expect(open({ kind: "other" }, "not from here").startError).toBeUndefined();
    const made = open({}, "not from here");
    expect(made).toMatchObject({
      outcome: "opened",
      startError: "not from here",
    });
    expect(starter.started).toEqual([]);
    expect(reports.rows.map((r) => r.status)).toEqual(["open", "open"]);
  });
});
