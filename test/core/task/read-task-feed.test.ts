import { describe, expect, it } from "vitest";
import { ReadTaskFeedQuery } from "../../../src/core/task/queries/read-task-feed/read-task-feed.query.ts";
import { ReadTaskFeedUseCase } from "../../../src/core/task/queries/read-task-feed/read-task-feed.use-case.ts";
import { setup } from "./fakes.ts";

describe("ReadTaskFeedUseCase", () => {
  it("skips other callers' tasks but moves the cursor past them", () => {
    const s = setup();
    s.task("t_1", "working", { requestedBy: "x" });
    const useCase = new ReadTaskFeedUseCase({
      ...s.tasks,
      eventsSince: (cursor: number) =>
        cursor < 9
          ? [{ taskId: "t_1", type: "task.state", data: {}, cursor: 9 }]
          : [],
    });
    const read = (cursor: number) =>
      useCase.execute(new ReadTaskFeedQuery("boss" as any, cursor));
    expect(read(0)).toEqual({ lines: [], cursor: 9 });
    expect(read(9)).toEqual({ lines: [], cursor: 9 });
  });
});
