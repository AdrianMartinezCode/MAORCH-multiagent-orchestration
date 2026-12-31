import { describe, expect, it } from "vitest";
import { ChangeTasksCommand } from "../../../src/core/task/commands/change-tasks/change-tasks.command.ts";
import { ChangeTasksUseCase } from "../../../src/core/task/commands/change-tasks/change-tasks.use-case.ts";

describe("ChangeTasksUseCase", () => {
  it("applies in the unit of work, then aborts and announces cancelled before queued", async () => {
    const calls: unknown[] = [];
    const useCase = new ChangeTasksUseCase(
      {
        run: <T>(work: () => T) => {
          calls.push("begin");
          const result = work();
          calls.push("commit");
          return result;
        },
      },
      {
        execute: () => {
          calls.push("apply");
          return {
            queued: [{ id: "m1" }],
            cancelled: [
              { thread: "th", ids: ["m0"], approvals: [], questions: [] },
            ],
          };
        },
      } as any,
      {
        emit: (e: any) => calls.push(e.type),
        subscribe: () => () => {},
      } as any,
      { abort: (ids: string[]) => calls.push(ids) } as any,
    );
    await useCase.execute(new ChangeTasksCommand([]));
    expect(calls).toEqual([
      "begin",
      "apply",
      "commit",
      ["m0"],
      "thread_cancelled",
      "message_queued",
    ]);
  });
});
