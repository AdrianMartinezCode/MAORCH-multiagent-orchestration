// `open-report` writes all of the report and its investigation, or none.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenReportCommand } from "../../../src/features/evals/commands/open-report/open-report.command.ts";
import type { EvalReportsModuleDeps } from "../../../src/features/evals/eval-reports.module.ts";
import { atomicSetup } from "./atomic-setup.ts";

let s: ReturnType<typeof atomicSetup>;
beforeEach(() => {
  s = atomicSetup();
});
afterEach(() => s.close());

const bug = new OpenReportCommand({
  target: "builder",
  tasks: [],
  kind: "bug",
  what: "it looped",
  reporter: "human",
});

describe("openReport, one unit of work", () => {
  it("leaves no report, task, message or event when a later write fails", () => {
    vi.spyOn(s.store.evalReports, "setInvestigation").mockImplementation(() => {
      throw new Error("boom");
    });
    const { reports } = s.build();

    expect(() => reports.openReport.execute(bug)).toThrow("boom");

    expect({
      reports: s.rows("eval_reports"),
      tasks: s.rows("tasks"),
      messages: s.rows("messages"),
      events: s.published,
    }).toEqual({ reports: 0, tasks: 0, messages: 0, events: [] });
  });

  it("keeps the report open with startError when there is no investigator", () => {
    const { reports } = s.build({
      findAgent: {
        execute: ({ id }) =>
          id === "eval-lead"
            ? null
            : ({ id } as unknown as ReturnType<
                EvalReportsModuleDeps["findAgent"]["execute"]
              >),
      },
    });

    const opened = reports.openReport.execute(bug);

    expect(opened.outcome).toBe("opened");
    expect(opened.startError).toEqual(expect.any(String));
    expect(s.store.evalReports.get(opened.report.id)?.status).toBe("open");
    expect(s.rows("tasks")).toBe(0);
  });
});
