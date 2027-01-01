import { describe, expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { CloseReportCommand } from "../../../src/features/evals/commands/close-report/close-report.command.ts";
import { CloseReportUseCase } from "../../../src/features/evals/commands/close-report/close-report.use-case.ts";
import { ReportAlreadyClosedError } from "../../../src/features/evals/domain/errors/report-already-closed.error.ts";
import { ReportNotFoundError } from "../../../src/features/evals/domain/errors/report-not-found.error.ts";
import { VerdictSeverityError } from "../../../src/features/evals/domain/errors/verdict-severity.error.ts";
import {
  type Report,
  reportClosedMessage,
} from "../../../src/features/evals/domain/model/report.ts";
import { aMessage } from "../fakes/a-message.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import {
  aReport,
  FakeReports,
  FakeTaskChanges,
  TrackedUnitOfWork,
} from "./report-fakes.ts";

function setup(rows: Report[]) {
  const reports = new FakeReports(rows);
  const unitOfWork = new TrackedUnitOfWork();
  const changes = new FakeTaskChanges(unitOfWork, [aMessage()]);
  const events = new RecordingEvents();
  const useCase = new CloseReportUseCase(
    reports,
    changes,
    unitOfWork,
    events,
    new FakeClock(),
  );
  return { reports, unitOfWork, changes, events, useCase };
}

const shared = (id: string, reporter: string, replyThread: string | null) =>
  aReport({
    id,
    reporter,
    replyThread,
    status: "investigating",
    investigationTask: "t_inv",
  });

describe("CloseReportUseCase", () => {
  it("closes the report and those of its investigation with the verdict", () => {
    const { reports, useCase } = setup([
      shared("rp_1", "human", null),
      shared("rp_2", "human", null),
    ]);
    const done = useCase.execute(
      new CloseReportCommand("rp_1", "confirmed", "high", "real"),
    );
    expect(done).toEqual({ closed: ["rp_1", "rp_2"] });
    expect(reports.get("rp_2")).toMatchObject({
      status: "closed",
      verdict: "confirmed",
      severity: "high",
      summary: "real",
      closedAt: "1970-01-01T00:00:00.000Z",
    });
  });

  it("replies to each agent reporter's task in one unit of work and publishes each", () => {
    const { reports, unitOfWork, changes, events, useCase } = setup([
      shared("rp_1", "worker", Task.threadOf("t_a")),
      shared("rp_2", "tester", Task.threadOf("t_b")),
      shared("rp_3", "human", Task.threadOf("t_c")),
      shared("rp_4", "system", Task.threadOf("t_d")),
      shared("rp_5", "external:ci", Task.threadOf("t_e")),
      shared("rp_6", "worker", "chat"),
    ]);
    useCase.execute(
      new CloseReportCommand("rp_1", "one-off", undefined, "once"),
    );
    const reply = (id: string, taskId: string) => {
      const report = reports.get(id) ?? aReport();
      return {
        inside: true,
        changes: [
          {
            op: "reply",
            taskId,
            from: "evals:report",
            message: reportClosedMessage(report),
          },
        ],
      };
    };
    expect(changes.applied).toEqual([
      reply("rp_1", "t_a"),
      reply("rp_2", "t_b"),
    ]);
    expect(unitOfWork.runs).toBe(1);
    expect(events.emitted.map((e) => e.type)).toEqual([
      "message_queued",
      "message_queued",
    ]);
  });

  it("refuses a report that does not exist or is closed", () => {
    const { useCase } = setup([aReport({ status: "closed" })]);
    const close = (id: string) => () =>
      useCase.execute(new CloseReportCommand(id, "one-off", undefined, "done"));
    expect(close("rp_no")).toThrow(ReportNotFoundError);
    expect(close("rp_1")).toThrow(ReportAlreadyClosedError);
  });

  it("asks a severity of a confirmed verdict and of no other", () => {
    const { useCase, reports } = setup([aReport()]);
    const without = () =>
      useCase.execute(
        new CloseReportCommand("rp_1", "confirmed", undefined, "x"),
      );
    const withOne = () =>
      useCase.execute(new CloseReportCommand("rp_1", "one-off", "low", "x"));
    expect(without).toThrow(VerdictSeverityError);
    expect(without).toThrow(
      "a confirmed verdict needs a severity: low, medium or high",
    );
    expect(withOne).toThrow(VerdictSeverityError);
    expect(withOne).toThrow("only a confirmed verdict takes a severity");
    expect(reports.get("rp_1")?.status).toBe("open");
  });
});
