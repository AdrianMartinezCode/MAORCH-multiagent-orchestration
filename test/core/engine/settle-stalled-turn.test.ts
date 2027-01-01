import { expect, it } from "vitest";
import { SettleStalledTurnCommand } from "../../../src/core/engine/settle-stalled-turn/settle-stalled-turn.command.ts";
import { SettleStalledTurnUseCase } from "../../../src/core/engine/settle-stalled-turn/settle-stalled-turn.use-case.ts";
import type {
  ActiveMessage,
  StoredMessage,
} from "../../../src/core/message/domain/model/message.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { FailTaskCommand } from "../../../src/core/task/commands/fail-task/fail-task.command.ts";
import { NotifyTaskCallerCommand } from "../../../src/core/task/commands/notify-task-caller/notify-task-caller.command.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskEventType } from "../../../src/core/task/domain/model/task-event.ts";
import type { FailTaskPort } from "../../../src/core/task/ports/in/fail-task.port.ts";
import type { NotifyTaskCallerPort } from "../../../src/core/task/ports/in/notify-task-caller.port.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aTask } from "../fakes/a-task.ts";
import { aTaskEvent } from "../fakes/a-task-event.ts";

const task = aTask();
const found: ActiveMessage = {
  ...aMessage({ status: "claimed", attempts: 1 }),
  updatedAt: "2026-01-01T00:00:00.000Z",
};
const notice = aMessage({ id: "n1", to: "boss" });
const failed = { notice, ended: [] };

const setup = (
  over: { stored?: StoredMessage; task?: Task; beat?: number } = {},
) => {
  const log: unknown[][] = [];
  const unitOfWork: UnitOfWork = {
    run: (work) => {
      log.push(["begin"]);
      const result = work();
      log.push(["end"]);
      return result;
    },
  };
  const queue = {
    maxAttempts: 3,
    get: () => over.stored ?? found,
    fail: (id: string, error: string) => {
      log.push(["fail", id, error]);
    },
    release: (id: string, error: string) => {
      log.push(["release", id, error]);
    },
  };
  const tasks = {
    ofThread: () => over.task ?? task,
    eventsOfType: () => [],
    append: (
      taskId: string,
      type: TaskEventType,
      data?: Record<string, unknown>,
    ) => {
      log.push(["append", taskId, type, data]);
      return aTaskEvent({ taskId, type });
    },
  };
  const failTask: FailTaskPort = {
    execute: (command) => {
      log.push(["fail task", command]);
      return failed;
    },
  };
  const notifyTaskCaller: NotifyTaskCallerPort = {
    execute: (command) => {
      log.push(["notify", command]);
      return notice;
    },
  };
  const useCase = new SettleStalledTurnUseCase(
    unitOfWork,
    queue,
    tasks,
    failTask,
    notifyTaskCaller,
    { lastBeat: () => over.beat },
  );
  return { log, useCase };
};

const silent = new SettleStalledTurnCommand(found, "silent", 21);
const error = "no progress for 21 min";
const event = (resumed: boolean) => [
  "append",
  "t_1",
  "run.stalled",
  {
    messageId: "m1",
    agent: "worker",
    kind: "silent",
    error,
    minutes: 21,
    resumed,
  },
];
const told = [
  "notify",
  new NotifyTaskCallerCommand(
    task,
    undefined,
    `Task t_1 (worker) stalled (${error}) and was resumed once. Nothing to do; it fails if it stalls again.`,
  ),
];

it("resumes an orphaned claim: releases, records and tells the caller in one unit of work", () => {
  const { log, useCase } = setup();
  expect(useCase.execute(silent)).toStrictEqual({ notice, ended: [] });
  expect(log).toStrictEqual([
    ["begin"],
    ["release", "m1", error],
    event(true),
    told,
    ["end"],
  ]);
});

it("leaves the release to a turn that still runs here", () => {
  const { log, useCase } = setup({ beat: 1 });
  useCase.execute(silent);
  expect(log).toStrictEqual([["begin"], event(true), told, ["end"]]);
});

it("fails the message and the task when no resume is left", () => {
  const { log, useCase } = setup({
    stored: aMessage({ status: "claimed", attempts: 3 }),
  });
  expect(useCase.execute(silent)).toStrictEqual(failed);
  expect(log).toStrictEqual([
    ["begin"],
    event(false),
    ["fail", "m1", error],
    ["fail task", new FailTaskCommand(task, `stalled: ${error}`)],
    ["end"],
  ]);
});

it.each([
  ["the message's status changed", { stored: aMessage({ status: "failed" }) }],
  ["the task is no longer working", { task: aTask({ state: "failed" }) }],
])("returns null and writes nothing when %s", (_when, over) => {
  const { log, useCase } = setup(over);
  expect(useCase.execute(silent)).toBeNull();
  expect(log).toStrictEqual([["begin"], ["end"]]);
});
