import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";

/** A queued message from `boss` to `worker`. */
export function aMessage(over: Partial<StoredMessage> = {}): StoredMessage {
  return {
    id: "m1",
    thread: "chat",
    from: "boss",
    to: "worker",
    kind: "task",
    body: "go",
    hops: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    status: "queued",
    attempts: 0,
    ...over,
  };
}
