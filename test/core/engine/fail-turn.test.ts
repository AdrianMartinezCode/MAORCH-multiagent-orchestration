import { expect, it } from "vitest";
import { FailTurnCommand } from "../../../src/core/engine/fail-turn/fail-turn.command.ts";
import { FailTurnUseCase } from "../../../src/core/engine/fail-turn/fail-turn.use-case.ts";
import type {
  Message,
  StoredMessage,
} from "../../../src/core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../src/core/message/ports/out/message.queue.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";

const message: Message = {
  id: "m1",
  thread: "t1",
  from: "human",
  to: "writer",
  kind: "tell",
  body: "go",
  hops: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
};

class OneMessage implements Pick<MessageQueue, "get" | "fail"> {
  readonly failed: string[] = [];
  constructor(private readonly current: StoredMessage | null) {}
  get = () => this.current;
  fail = (id: string, error: string) => {
    this.failed.push(`${id} ${error}`);
  };
}

const queued = (
  status: StoredMessage["status"],
  lastError?: string,
): StoredMessage => ({
  ...message,
  status,
  attempts: 1,
  ...(lastError !== undefined && { lastError }),
});

const immediate: UnitOfWork = { run: (work) => work() };

const fail = (queue: OneMessage) =>
  new FailTurnUseCase(immediate, queue).execute(
    new FailTurnCommand(message, "boom"),
  );

it("reads and fails the message inside one unit of work", () => {
  const log: string[] = [];
  const unitOfWork: UnitOfWork = {
    run: (work) => {
      log.push("begin");
      const result = work();
      log.push("end");
      return result;
    },
  };
  const queue: Pick<MessageQueue, "get" | "fail"> = {
    get: () => {
      log.push("get");
      return queued("claimed");
    },
    fail: () => {
      log.push("fail");
    },
  };
  new FailTurnUseCase(unitOfWork, queue).execute(
    new FailTurnCommand(message, "boom"),
  );
  expect(log).toEqual(["begin", "get", "fail", "end"]);
});

it("fails a claimed message with the error", () => {
  const queue = new OneMessage(queued("claimed"));
  expect(fail(queue)).toStrictEqual({ status: "failed", error: "boom" });
  expect(queue.failed).toEqual(["m1 boom"]);
});

it("reports a message no longer claimed as cancelled and fails nothing", () => {
  const queue = new OneMessage(queued("failed", "cancelled by the human"));
  expect(fail(queue)).toStrictEqual({
    status: "cancelled",
    error: "cancelled by the human",
  });
  expect(queue.failed).toEqual([]);
});

it("keeps the turn's error when the message is gone", () => {
  const queue = new OneMessage(null);
  expect(fail(queue)).toStrictEqual({ status: "cancelled", error: "boom" });
  expect(queue.failed).toEqual([]);
});
