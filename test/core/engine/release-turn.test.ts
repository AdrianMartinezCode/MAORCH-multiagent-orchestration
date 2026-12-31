import { expect, it } from "vitest";
import { ReleaseTurnCommand } from "../../../src/core/engine/release-turn/release-turn.command.ts";
import { ReleaseTurnUseCase } from "../../../src/core/engine/release-turn/release-turn.use-case.ts";
import type {
  Message,
  StoredMessage,
} from "../../../src/core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../src/core/message/ports/out/message.queue.ts";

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

const release = (queue: OneMessage, timedOut?: boolean) =>
  new ReleaseTurnUseCase(queue).execute(
    new ReleaseTurnCommand(message, "boom", timedOut),
  );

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
