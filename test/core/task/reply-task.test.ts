import { describe, expect, it } from "vitest";
import { ReplyTaskCommand } from "../../../src/core/task/commands/reply-task/reply-task.command.ts";
import { ReplyTaskUseCase } from "../../../src/core/task/commands/reply-task/reply-task.use-case.ts";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";
import { TaskQuestionClosedError } from "../../../src/core/task/domain/errors/task-question-closed.error.ts";

function setup(
  over: { reason?: string; deny?: boolean; moves?: boolean } = {},
) {
  const events = [
    { seq: 4, type: "task.state", data: { state: "input-required" } },
  ];
  const changes: any[] = [];
  const authorized: any[] = [];
  const task = { id: "t_1", requestedBy: "boss" };
  const useCase = new ReplyTaskUseCase(
    { execute: () => over.reason ?? null } as any,
    {
      execute: async (c: any) => {
        authorized.push(c);
        if (over.moves)
          events.push({
            seq: 5,
            type: "task.state",
            data: { state: "working" },
          });
        if (over.deny) throw new Error("denied");
      },
    } as any,
    { execute: (c: any) => changes.push(...c.changes) } as any,
    { get: () => task, events: () => events, chain: () => [task] } as any,
  );
  const run = async (asked?: number) =>
    useCase.execute(
      new ReplyTaskCommand("boss" as any, "t_1", "yes", "http", asked),
    );
  return { run, changes, authorized };
}

describe("ReplyTaskUseCase", () => {
  it("authorizes with the relation and applies the reply", async () => {
    const s = setup();
    await s.run(4);
    expect(s.authorized[0].facts).toEqual({ relation: "own" });
    expect(s.changes).toMatchObject([
      { op: "reply", taskId: "t_1", from: "boss", message: "yes" },
    ]);
  });

  it("refuses an answer to a question the task no longer asks", async () => {
    const s = setup({ reason: "no" });
    await expect(s.run(3)).rejects.toThrow(TaskQuestionClosedError);
    await expect(s.run(3)).rejects.toThrow(
      "task t_1 no longer asks the question you answered",
    );
  });

  it("checks the question again after authorizing", async () => {
    const s = setup({ moves: true });
    await expect(s.run(4)).rejects.toThrow(TaskQuestionClosedError);
    expect(s.authorized).toHaveLength(1);
    expect(s.changes).toEqual([]);
  });

  it("refuses what the action check refuses", async () => {
    const s = setup({ reason: "no task t_1" });
    await expect(s.run()).rejects.toThrow(InvalidTaskError);
    expect(s.changes).toEqual([]);
  });

  it("changes nothing when denied", async () => {
    const s = setup({ deny: true });
    await expect(s.run()).rejects.toThrow("denied");
    expect(s.changes).toEqual([]);
  });
});
