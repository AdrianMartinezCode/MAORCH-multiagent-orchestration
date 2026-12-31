import { describe, expect, it } from "vitest";
import { WatchTaskQuery } from "../../../src/core/task/queries/watch-task/watch-task.query.ts";
import { WatchTaskUseCase } from "../../../src/core/task/queries/watch-task/watch-task.use-case.ts";
import { setup } from "./fakes.ts";

describe("WatchTaskUseCase", () => {
  it("waits until the deadline and moves the cursor past skipped events", async () => {
    const s = setup();
    s.task("t_1");
    let time = 0;
    const useCase = new WatchTaskUseCase(
      { execute: () => ({}) } as any,
      {
        ...s.tasks,
        events: (_: string, after: number) =>
          after < 7 ? [{ seq: 7, type: "skipped" }] : [],
      },
      {
        now: () => time,
        sleep: async (ms: number) => {
          time += ms;
        },
      },
    );
    const got = await useCase.execute(
      new WatchTaskQuery("boss" as any, "t_1", 0, 1),
    );
    expect(got).toMatchObject({ events: [], cursor: 7 });
    expect(time).toBe(1000);
  });
});
