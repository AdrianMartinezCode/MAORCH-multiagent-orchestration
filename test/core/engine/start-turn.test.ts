import { expect, it } from "vitest";
import { StartTurnCommand } from "../../../src/core/engine/start-turn/start-turn.command.ts";
import { StartTurnUseCase } from "../../../src/core/engine/start-turn/start-turn.use-case.ts";
import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import type { StartTaskRunPort } from "../../../src/core/task/ports/in/start-task-run.port.ts";
import { aMessage } from "../fakes/a-message.ts";

const message = aMessage();

const setup = (stored: StoredMessage | null) => {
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
    get: (id: string) => {
      log.push(["get", id]);
      return stored;
    },
  };
  const startTaskRun: StartTaskRunPort = {
    execute: (command) => {
      log.push(["start task run", command.message]);
    },
  };
  const useCase = new StartTurnUseCase(unitOfWork, queue, startTaskRun);
  return { log, result: () => useCase.execute(new StartTurnCommand(message)) };
};

it("starts the task's run of a claimed message in one unit of work and returns it as stored", () => {
  const stored = aMessage({ status: "claimed" });
  const { log, result } = setup(stored);
  expect(result()).toBe(stored);
  expect(log).toStrictEqual([
    ["begin"],
    ["get", "m1"],
    ["start task run", message],
    ["end"],
  ]);
});

it("starts nothing for a message no longer claimed and returns it", () => {
  const stored = aMessage({ status: "failed" });
  const { log, result } = setup(stored);
  expect(result()).toBe(stored);
  expect(log).toStrictEqual([["begin"], ["get", "m1"], ["end"]]);
});

it("returns null and starts nothing when the message is gone", () => {
  const { log, result } = setup(null);
  expect(result()).toBeNull();
  expect(log).toStrictEqual([["begin"], ["get", "m1"], ["end"]]);
});
