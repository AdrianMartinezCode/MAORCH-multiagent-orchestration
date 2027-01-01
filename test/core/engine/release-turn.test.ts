import { expect, it } from "vitest";
import { ReleaseTurnCommand } from "../../../src/core/engine/release-turn/release-turn.command.ts";
import { ReleaseTurnUseCase } from "../../../src/core/engine/release-turn/release-turn.use-case.ts";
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

class OneMessage implements Pick<MessageQueue, "get" | "release"> {
  readonly released: string[] = [];
  constructor(private readonly current: StoredMessage | null) {}
  get = () => this.current;
  release = (id: string, error: string) => {
    this.released.push(`${id} ${error}`);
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

const release = (queue: OneMessage, timedOut?: boolean) =>
  new ReleaseTurnUseCase(immediate, queue).execute(
    new ReleaseTurnCommand(message, "boom", timedOut),
  );

it("reads and releases the message inside one unit of work", () => {
  const log: string[] = [];
  const unitOfWork: UnitOfWork = {
    run: (work) => {
      log.push("begin");
      const result = work();
      log.push("end");
      return result;
    },
  };
  const queue: Pick<MessageQueue, "get" | "release"> = {
    get: () => {
      log.push("get");
      return queued("claimed");
    },
    release: () => {
      log.push("release");
    },
  };
  new ReleaseTurnUseCase(unitOfWork, queue).execute(
    new ReleaseTurnCommand(message, "boom"),
  );
  expect(log).toEqual(["begin", "get", "release", "end"]);
});

it("releases a claimed message with the error", () => {
  const queue = new OneMessage(queued("claimed"));
  expect(release(queue)).toStrictEqual({ status: "released", error: "boom" });
  expect(queue.released).toEqual(["m1 boom"]);
});

it("says that a released turn timed out", () => {
  expect(release(new OneMessage(queued("claimed")), true)).toStrictEqual({
    status: "released",
    error: "boom",
    timedOut: true,
  });
});

it("reports a message no longer claimed as cancelled and releases nothing", () => {
  const queue = new OneMessage(queued("failed", "cancelled by the human"));
  expect(release(queue)).toStrictEqual({
    status: "cancelled",
    error: "cancelled by the human",
  });
  expect(queue.released).toEqual([]);
});

it("keeps the turn's error when the message is gone", () => {
  expect(release(new OneMessage(null))).toStrictEqual({
    status: "cancelled",
    error: "boom",
  });
});
