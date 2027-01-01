import { describe, expect, it } from "vitest";
import { GetReportQuery } from "../../../src/features/evals/queries/get-report/get-report.query.ts";
import { GetReportUseCase } from "../../../src/features/evals/queries/get-report/get-report.use-case.ts";
import { aReport, FakeReports } from "./report-fakes.ts";

const get = (id: string) =>
  new GetReportUseCase(new FakeReports([aReport()])).execute(
    new GetReportQuery(id),
  );

describe("GetReportUseCase", () => {
  it("answers the report of the id", () => {
    expect(get("rp_1")).toEqual(aReport());
  });

  it("answers null when there is none", () => {
    expect(get("rp_no")).toBeNull();
  });
});
