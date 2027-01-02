import { describe, expect, it } from "vitest";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { CancelTaskCommand } from "../../../src/core/task/commands/cancel-task/cancel-task.command.ts";
import { CancelTaskUseCase } from "../../../src/core/task/commands/cancel-task/cancel-task.use-case.ts";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";
import { TaskStateError } from "../../../src/core/task/domain/errors/task-state.error.ts";
import type { TaskChange } from "../../../src/core/task/domain/model/task-change.ts";
import { CheckTaskActionUseCase } from "../../../src/core/task/queries/check-task-action/check-task-action.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeTaskHoldReader } from "../fakes/fake-task-hold.reader.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

function setup(deny = false, reason: string | null = null) {
  const changes: TaskChange[] = [];
  const tasks = new InMemoryTaskRepository();
  const task = tasks.seed(aTask({ id: "t_1" }));
  const useCase = new CancelTaskUseCase(
    {
      execute: () => {
        if (reason) throw new InvalidTaskError(reason);
      },
    },
    {
      execute: async () => {
        if (deny) throw new Error("denied");
      },
    },
    {
      execute: (c) => {
        changes.push(...c.changes);
      },
    },
    tasks,
  );
  const run = async () => useCase.execute(new CancelTaskCommand("boss", "t_1"));
  return { run, changes, task };
}

describe("CancelTaskUseCase", () => {
  it("cancels the task and returns it", async () => {
    const s = setup();
    expect(await s.run()).toEqual(s.task);
    expect(s.changes).toEqual([{ op: "cancel", taskId: "t_1", by: "boss" }]);
  });

  it("refuses a missing task as invalid, not as not found", async () => {
    const s = setup(false, "no task t_1");
    await expect(s.run()).rejects.toThrow(InvalidTaskError);
    await expect(s.run()).rejects.toThrow("no task t_1");
    expect(s.changes).toEqual([]);
  });

  it("changes nothing when denied", async () => {
    const s = setup(true);
    await expect(s.run()).rejects.toThrow("denied");
    expect(s.changes).toEqual([]);
  });

  it("refuses a task that ended while it was authorized", async () => {
    const tasks = new InMemoryTaskRepository();
    tasks.seed(aTask({ id: "t_1" }));
    const changes: TaskChange[] = [];
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const useCase = new CancelTaskUseCase(
      new CheckTaskActionUseCase(
        tasks,
        new ListPendingApprovalsUseCase(new InMemoryApprovalRepository()),
        new ListPendingQuestionsUseCase(new InMemoryQuestionRepository()),
        new FakeTaskHoldReader(),
      ),
      { execute: () => gate },
      {
        execute: (c) => {
          changes.push(...c.changes);
        },
      },
      tasks,
    );
    const cancel = useCase.execute(new CancelTaskCommand("boss", "t_1"));
    tasks.seed(aTask({ id: "t_1", state: "completed" }));
    release();
    await expect(cancel).rejects.toThrow(TaskStateError);
    expect(changes).toEqual([]);
  });
});
