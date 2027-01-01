import { describe, expect, it } from "vitest";
import { ListReportsQuery } from "../../../src/features/evals/queries/list-reports/list-reports.query.ts";
import { ListReportsUseCase } from "../../../src/features/evals/queries/list-reports/list-reports.use-case.ts";
import { aReport, FakeReports } from "./report-fakes.ts";

describe("ListReportsUseCase", () => {
  it("passes the filter through and answers what the store lists", () => {
    const reports = new FakeReports([aReport()]);
    const filter = {
      target: "worker",
      status: "open",
      reporter: "human",
      limit: 5,
    } as const;
    const listed = new ListReportsUseCase(reports).execute(
      new ListReportsQuery(filter),
    );
    expect(listed).toEqual([aReport()]);
    expect(reports.listed).toEqual([filter]);
  });
});
