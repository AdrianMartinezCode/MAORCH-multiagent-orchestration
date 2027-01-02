import { describe, expect, it } from "vitest";
import { RefusedError } from "../../../src/core/shared/refused.error.ts";
import { CreateFollowedTaskCommand } from "../../../src/core/subscription/commands/create-followed-task/create-followed-task.command.ts";
import { CreateFollowedTaskUseCase } from "../../../src/core/subscription/commands/create-followed-task/create-followed-task.use-case.ts";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { CreateTaskPort } from "../../../src/core/task/ports/in/create-task.port.ts";
import { who, world } from "./setup.ts";

/** Records what it is asked and answers with `answer`. */
class StubCreateTask implements CreateTaskPort {
  readonly commands: CreateTaskCommand[] = [];

  constructor(private readonly answer: () => Promise<Task>) {}

  execute(command: CreateTaskCommand): Promise<Task> {
    this.commands.push(command);
    return this.answer();
  }
}

const command = new CreateFollowedTaskCommand(who, "worker", "do it", "repo");

/** A world whose create-task stores the task `t_1` and returns it. */
function creating() {
  const w = world();
  const createTask = new StubCreateTask(async () => w.task("t_1"));
  const useCase = new CreateFollowedTaskUseCase(createTask, w.subscribe);
  return { w, createTask, useCase };
}

describe("CreateFollowedTask", () => {
  it("asks create-task for the caller's task and returns it", async () => {
    const { w, createTask, useCase } = creating();
    const task = await useCase.execute(command);
    expect(createTask.commands).toEqual([
      new CreateTaskCommand(who.caller, "worker", "do it", "repo"),
    ]);
    // The repository hands out copies, so this compares by value.
    expect(task).toEqual(w.tasks.get("t_1"));
  });

  it("passes the requested budget to create-task", async () => {
    const { createTask, useCase } = creating();
    await useCase.execute(
      new CreateFollowedTaskCommand(who, "worker", "do it", "repo", 2),
    );
    expect(createTask.commands[0]).toMatchObject({ requestedBudgetUsd: 2 });
    expect(createTask.commands[0]?.budgetUsd).toBeUndefined();
  });

  it("makes the session follow the created task", async () => {
    const { w, useCase } = creating();
    await useCase.execute(command);
    expect(w.subscriptions.list(who)).toEqual([
      expect.objectContaining({ target: "task:t_1", level: "actionable" }),
    ]);
  });

  it("leaves no subscription when the task is refused", async () => {
    const w = world();
    const refusal = new RefusedError("not allowed", "denied");
    const createTask = new StubCreateTask(() => Promise.reject(refusal));
    const useCase = new CreateFollowedTaskUseCase(createTask, w.subscribe);
    await expect(useCase.execute(command)).rejects.toBe(refusal);
    expect(w.followed()).toEqual([]);
  });

  it("subscribes only after create-task has finished", async () => {
    const w = world();
    const pending = Promise.withResolvers<Task>();
    // Stored already, so that an early subscribe would succeed and be seen.
    w.task("t_1");
    const task = w.tasks.get("t_1");
    if (!task) throw new Error("t_1 was not seeded");
    const createTask = new StubCreateTask(() => pending.promise);
    const useCase = new CreateFollowedTaskUseCase(createTask, w.subscribe);
    // Caught at once, so that an early rejection is not left unhandled.
    const outcome = useCase.execute(command).catch((error: unknown) => error);
    await new Promise((resolve) => setImmediate(resolve));
    expect(w.followed()).toEqual([]);

    pending.resolve(task);
    expect(await outcome).toBe(task);
    expect(w.followed()).toEqual(["task:t_1"]);
  });
});
