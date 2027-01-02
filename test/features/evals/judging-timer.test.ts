// The clock of weekly judging (ADR 0227): a tick when the server starts and
// every 10 seconds.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  JUDGE_EVERY_MS,
  startJudging,
} from "../../../src/features/evals/adapters/in/timer/judging.ts";
import { JudgeWeekCommand } from "../../../src/features/evals/commands/judge-week/judge-week.command.ts";

afterEach(() => vi.restoreAllMocks());

function setup(execute = vi.fn(async (_command: JudgeWeekCommand) => {})) {
  const timer = { ms: 0, tick: () => {}, cleared: false };
  const stop = startJudging(
    { execute },
    {
      now: () => 0,
      every: (ms: number, tick: () => void) => {
        timer.ms = ms;
        timer.tick = tick;
        return () => {
          timer.cleared = true;
        };
      },
    },
  );
  return { execute, timer, stop };
}

describe("startJudging", () => {
  it("judges at once and every 10 seconds", () => {
    const s = setup();
    expect(s.execute.mock.calls).toEqual([[new JudgeWeekCommand()]]);
    expect(s.timer.ms).toBe(JUDGE_EVERY_MS);
    expect(JUDGE_EVERY_MS).toBe(10_000);
    s.timer.tick();
    expect(s.execute).toHaveBeenCalledTimes(2);
  });

  it("writes a failed tick to stderr and runs the next one", async () => {
    const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const s = setup(
      vi.fn(async (_command: JudgeWeekCommand) => {
        throw new Error("boom");
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(write).toHaveBeenCalledWith(expect.stringContaining("boom"));
    s.timer.tick();
    expect(s.execute).toHaveBeenCalledTimes(2);
  });

  it("clears the timer with the function it returns", () => {
    const s = setup();
    s.stop();
    expect(s.timer.cleared).toBe(true);
  });
});
