import { expect, it } from "vitest";
import type { SweepEntry } from "../../../src/core/worktree/domain/model/sweep-report.ts";
import { GetLastSweepQuery } from "../../../src/core/worktree/queries/get-last-sweep/get-last-sweep.query.ts";
import { GetLastSweepUseCase } from "../../../src/core/worktree/queries/get-last-sweep/get-last-sweep.use-case.ts";

it("returns the entries of the last sweep recorded", async () => {
  const entries: SweepEntry[] = [
    {
      sweep: "2027-01-01T00:00:00.000Z",
      at: "2027-01-01T00:00:01.000Z",
      repo: "/repo/.git",
      folder: "coder@t1",
      action: "kept",
      reason: "a reason",
    },
  ];
  const useCase = new GetLastSweepUseCase({ lastSweep: async () => entries });
  await expect(useCase.execute(new GetLastSweepQuery())).resolves.toBe(entries);
});
