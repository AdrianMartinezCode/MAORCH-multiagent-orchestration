import { expect, it } from "vitest";
import { RestoreSweptBranchCommand } from "../../../src/core/worktree/commands/restore-swept-branch/restore-swept-branch.command.ts";
import { RestoreSweptBranchUseCase } from "../../../src/core/worktree/commands/restore-swept-branch/restore-swept-branch.use-case.ts";
import type { SweepEntry } from "../../../src/core/worktree/domain/model/sweep-report.ts";

const entry = (fields: Partial<SweepEntry>): SweepEntry => ({
  sweep: "2027-01-01T00:00:00.000Z",
  at: "2027-01-01T00:00:01.000Z",
  repo: "/a/.git",
  folder: "coder@t1",
  action: "removed",
  reason: "merged",
  ...fields,
});

it("asks for the name in each repo where a sweep saved commits, once", async () => {
  const asked: { saved: readonly string[]; name: string }[] = [];
  const answer = { ok: true, lines: ["restored branch agent/x"] };
  const useCase = new RestoreSweptBranchUseCase(
    {
      restore: async (saved, name) => {
        asked.push({ saved, name });
        return answer;
      },
    },
    {
      entries: async () => [
        entry({ saved: ["ref1"] }),
        entry({ saved: ["ref2"] }),
        entry({ repo: "/b/.git", saved: ["ref3"] }),
        entry({ repo: "/nothing-saved/.git" }),
        entry({ repo: null, saved: ["ref4"] }),
      ],
    },
  );

  await expect(
    useCase.execute(new RestoreSweptBranchCommand("agent/x")),
  ).resolves.toBe(answer);
  expect(asked).toEqual([{ saved: ["/a/.git", "/b/.git"], name: "agent/x" }]);
});
