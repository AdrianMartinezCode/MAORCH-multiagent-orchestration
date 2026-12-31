import { describe, expect, it } from "vitest";
import { WaitForTaskQuery } from "../../../src/core/task/queries/wait-for-task/wait-for-task.query.ts";
import { WaitForTaskUseCase } from "../../../src/core/task/queries/wait-for-task/wait-for-task.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";

describe("WaitForTaskUseCase", () => {
  it("returns the task when final, or as it is at the deadline", async () => {
    const clock = new FakeClock();
    const wait = (finalAt: number) =>
      new WaitForTaskUseCase(
        {
          execute: () => ({
            task: aTask({
              state: clock.time >= finalAt ? "completed" : "working",
            }),
            events: [],
          }),
        },
        clock,
      ).execute(new WaitForTaskQuery("boss", "t_1", 1));
    expect((await wait(500)).state).toBe("completed");
    expect(clock.time).toBe(500);
    clock.time = 0;
    expect((await wait(9999)).state).toBe("working");
    expect(clock.time).toBe(1000);
  });
});
