import { describe, expect, it } from "vitest";
import { WaitForTaskQuery } from "../../../src/core/task/queries/wait-for-task/wait-for-task.query.ts";
import { WaitForTaskUseCase } from "../../../src/core/task/queries/wait-for-task/wait-for-task.use-case.ts";

describe("WaitForTaskUseCase", () => {
  it("returns the task when final, or as it is at the deadline", async () => {
    let time = 0;
    const clock = {
      now: () => time,
      sleep: async (ms: number) => {
        time += ms;
      },
    };
    const wait = (finalAt: number) =>
      new WaitForTaskUseCase(
        {
          execute: () => ({
            task: { state: time >= finalAt ? "completed" : "working" },
            events: [],
          }),
        } as any,
        clock,
      ).execute(new WaitForTaskQuery("boss" as any, "t_1", 1));
    expect((await wait(500)).state).toBe("completed");
    expect(time).toBe(500);
    time = 0;
    expect((await wait(9999)).state).toBe("working");
    expect(time).toBe(1000);
  });
});
