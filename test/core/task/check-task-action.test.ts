import { describe, expect, it } from "vitest";
import { CheckTaskActionQuery } from "../../../src/core/task/queries/check-task-action/check-task-action.query.ts";
import { CheckTaskActionUseCase } from "../../../src/core/task/queries/check-task-action/check-task-action.use-case.ts";
import { setup } from "./fakes.ts";

describe("CheckTaskActionUseCase", () => {
  it("says why an actor may not take a task action", () => {
    const s = setup();
    const approvals = { pending: () => s.waits.approvals };
    const questions = { pending: () => s.waits.questions };
    const useCase = new CheckTaskActionUseCase(s.tasks, approvals, questions);
    const why = (action: any, actor = "boss", thread?: string) =>
      useCase.execute(new CheckTaskActionQuery(action, actor as any, thread));
    const mine = s.task("t_1");
    s.task("t_2", "completed");
    const reply = (taskId: string) => ({ kind: "reply_task", taskId });

    const update = { kind: "update_task" };
    expect(why(update, "worker", mine.thread)).toBeNull();
    expect(why(update, "worker")).toMatch("only on a task you are doing");
    expect(why(update, "boss", mine.thread)).toMatch("only on a task");
    expect(why(update, "worker", "task:t_2")).not.toBeNull();
    expect(why(reply("x"))).toBe("no task x");
    expect(why(reply("t_2"))).toMatch("not waiting for input");
    expect(why({ kind: "cancel_task", taskId: "t_2" })).toBe(
      "task t_2 is completed",
    );
    expect(why({ kind: "create_task", agent: "boss" })).toMatch("to itself");

    s.waits.approvals.push({ id: "a1", thread: mine.thread });
    expect(why(reply("t_1"))).toMatch("waits on an approval (a1)");
    s.waits.questions.push({ id: "q1", thread: mine.thread });
    expect(why(reply("t_1"))).toMatch("human question (q1)");
    expect(why(reply("t_1"), "external:x")).toMatch("answer_question q1");
  });
});
