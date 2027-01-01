// `close-report` closes every report of the investigation and tells every
// reporter, or does none of it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { ApplyTaskChangesPort } from "../../../src/core/task/ports/in/apply-task-changes.port.ts";
import { CloseReportCommand } from "../../../src/features/evals/commands/close-report/close-report.command.ts";
import { newReport } from "../../../src/features/evals/domain/model/report.ts";
import { atomicSetup } from "./atomic-setup.ts";

let s: ReturnType<typeof atomicSetup>;
beforeEach(() => {
  s = atomicSetup();
});
afterEach(() => s.close());

/** A report under investigation `t_inv`, asked from the task `taskId`. */
function asked(id: string, taskId: string) {
  s.applyTaskChanges.execute(
    new ApplyTaskChangesCommand([
      {
        op: "create",
        id: taskId,
        agent: "builder",
        input: "x",
        requestedBy: "human",
      },
    ]),
  );
  s.store.evalReports.add({
    ...newReport(
      {
        target: "builder",
        tasks: [],
        kind: "bug",
        what: "it looped",
        reporter: "builder",
        fromTask: taskId,
        replyThread: `task:${taskId}`,
      },
      id,
      "2026-12-19T10:00:00.000Z",
    ),
    status: "investigating",
    investigationTask: "t_inv",
  });
}

describe("closeReport, one unit of work", () => {
  it("closes nothing and replies to nobody when the second reply fails", () => {
    asked("rp_1", "t_1");
    asked("rp_2", "t_2");
    const before = s.rows("messages");
    let calls = 0;
    const applyTaskChanges: ApplyTaskChangesPort = {
      execute: (command) => {
        if (++calls === 2) throw new Error("boom");
        return s.applyTaskChanges.execute(command);
      },
    };
    const { reports } = s.build({ applyTaskChanges });
    s.published.length = 0;

    expect(() =>
      reports.closeReport.execute(
        new CloseReportCommand("rp_1", "one-off", undefined, "a flaky tool"),
      ),
    ).toThrow("boom");

    expect({
      statuses: ["rp_1", "rp_2"].map(
        (id) => s.store.evalReports.get(id)?.status,
      ),
      replies: s.rows("messages") - before,
      events: s.published,
    }).toEqual({
      statuses: ["investigating", "investigating"],
      replies: 0,
      events: [],
    });
  });
});
