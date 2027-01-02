import { describe, expect, it } from "vitest";
import { AdvanceOpenRunsUseCase } from "../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.use-case.ts";
import type { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { UnreadableRunError } from "../../../src/features/workflows/domain/errors/unreadable-run.error.ts";

/** A timer over the runs `ids`, oldest first, whose advance is `work`. */
function timer(ids: string[], work: (id: string) => void = () => {}) {
  const calls: AdvanceRunCommand[] = [];
  const logged: string[] = [];
  const use = new AdvanceOpenRunsUseCase(
    { openRuns: () => ids.map((id) => ({ id }) as never) },
    {
      execute: async (command) => {
        calls.push(command);
        if (!command.giveUp) work(command.runId);
      },
    },
    (line) => {
      logged.push(line);
    },
  );
  return { use, calls, logged };
}

const broken = (id: string) => {
  if (id === "r1") throw new Error("boom");
};

describe("advance-open-runs", () => {
  it("advances every open run, oldest first", async () => {
    const t = timer(["r1", "r2", "r3"]);
    await t.use.execute();
    expect(t.calls.map((c) => c.runId)).toEqual(["r1", "r2", "r3"]);
  });

  it("goes on after a run that throws, and logs it", async () => {
    const t = timer(["r1", "r2"], broken);
    await t.use.execute();
    expect(t.calls.map((c) => c.runId)).toEqual(["r1", "r2"]);
    expect(t.logged.join("\n")).toContain("r1");
  });

  it("gives a run up after five errors in a row", async () => {
    const t = timer(["r1"], broken);
    for (let i = 0; i < 4; i++) await t.use.execute();
    expect(t.calls.some((c) => c.giveUp)).toBe(false);
    for (let i = 0; i < 2; i++) await t.use.execute();
    expect(t.calls.some((c) => c.giveUp)).toBe(true);
  });

  it("counts only errors in a row", async () => {
    let n = 0;
    const t = timer(["r1"], () => {
      if (++n % 5 !== 0) throw new Error("boom");
    });
    for (let i = 0; i < 12; i++) await t.use.execute();
    expect(t.calls).toHaveLength(12);
    expect(t.calls.some((c) => c.giveUp)).toBe(false);
  });

  it("only logs an unreadable run, once", async () => {
    const t = timer(["r1"], (id) => {
      throw new UnreadableRunError(id, "bad state");
    });
    for (let i = 0; i < 8; i++) await t.use.execute();
    expect(t.logged).toHaveLength(1);
    expect(t.calls.some((c) => c.giveUp)).toBe(false);
  });
});
