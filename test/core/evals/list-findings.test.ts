import { describe, expect, it } from "vitest";
import type { Finding } from "../../../src/features/evals/domain/model/finding.ts";
import type { FindingRepository } from "../../../src/features/evals/ports/out/finding.repository.ts";
import { ListFindingsQuery } from "../../../src/features/evals/queries/list-findings/list-findings.query.ts";
import { ListFindingsUseCase } from "../../../src/features/evals/queries/list-findings/list-findings.use-case.ts";

const finding: Finding = {
  id: "f1",
  taskId: "t_1",
  target: "worker",
  label: "loop",
  note: null,
  by: "eval-lead",
  at: "2026-01-01T00:00:00.000Z",
};

function list(filter: ListFindingsQuery["filter"]) {
  const asked: ListFindingsQuery["filter"][] = [];
  const findings: Pick<FindingRepository, "list"> = {
    list: (f) => {
      asked.push(f);
      return [finding];
    },
  };
  const found = new ListFindingsUseCase(findings).execute(
    new ListFindingsQuery(filter),
  );
  return { asked, found };
}

describe("ListFindingsUseCase", () => {
  it("lists at most 20 unless asked otherwise", () => {
    const { asked, found } = list({});
    expect(found).toEqual([finding]);
    expect(asked).toEqual([{ limit: 20 }]);
  });

  it("passes the filter and its limit through", () => {
    const filter = {
      target: "worker",
      label: "loop",
      since: "2026-01-01T00:00:00.000Z",
      limit: 3,
    };
    expect(list(filter).asked).toEqual([filter]);
  });
});
