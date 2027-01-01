import { describe, expect, expectTypeOf, it } from "vitest";
import type { EvalReportView } from "../../../src/contract/evals.ts";
import {
  type ReportResponse,
  reportResponse,
} from "../../../src/features/evals/adapters/in/http/report.response.ts";
import { newReport } from "../../../src/features/evals/domain/model/report.ts";

describe("reportResponse", () => {
  const record = newReport(
    {
      target: "builder",
      tasks: ["t_1"],
      kind: "bug",
      what: "it ran the tests after the commit",
      reporter: "human",
    },
    "rp_1",
    "2026-12-19T10:00:00.000Z",
  );

  it("is the contract's report", () => {
    expectTypeOf<ReportResponse>().toEqualTypeOf<EvalReportView>();
  });

  it("gives the fields of the API in their order", () => {
    expect(Object.keys(reportResponse(record))).toEqual([
      "id",
      "target",
      "tasks",
      "kind",
      "what",
      "expected",
      "reporter",
      "status",
      "investigation_task",
      "verdict",
      "created_at",
    ]);
  });
});
