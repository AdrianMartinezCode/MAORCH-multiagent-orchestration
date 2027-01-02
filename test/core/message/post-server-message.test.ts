import { describe, expect, it } from "vitest";
import { PostServerMessageCommand } from "../../../src/core/message/commands/post-server-message/post-server-message.command.ts";
import { PostServerMessageUseCase } from "../../../src/core/message/commands/post-server-message/post-server-message.use-case.ts";
import { threadGraph } from "../../../src/core/message/domain/model/thread-graph.ts";
import { hasInbox } from "../../../src/core/task/domain/model/task-notice.ts";
import { isOutside } from "../../../web/src/chat.ts";
import { aMessage } from "../fakes/a-message.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

function setup(hops: number[] = [], ended = false) {
  const queue = new InMemoryMessageQueue();
  const events = new RecordingEvents();
  const useCase = new PostServerMessageUseCase(
    { execute: ({ id }: { id: string }) => id === "worker" },
    {
      threadMessages: () =>
        hops.map((h, i) => aMessage({ id: `old${i}`, hops: h })),
    } as never,
    { execute: () => ended } as never,
    sendMessageInto(queue),
    new ImmediateUnitOfWork(),
    events,
  );
  const post = (thread = "task:a", to = "worker") =>
    useCase.execute(new PostServerMessageCommand(thread, to, "ready"));
  return { queue, events, post };
}

describe("PostServerMessageUseCase", () => {
  it("queues a tell from the server at the latest message's hops", () => {
    const s = setup([1, 3]);
    s.post();
    expect(s.queue.messages).toMatchObject([
      {
        thread: "task:a",
        from: "server",
        to: "worker",
        kind: "tell",
        body: "ready",
        hops: 3,
      },
    ]);
    expect(JSON.stringify(s.events)).toContain("message_queued");
  });

  it("starts at hop 0 in an empty thread", () => {
    const s = setup();
    s.post();
    expect(s.queue.messages[0]?.hops).toBe(0);
  });

  it.each([
    ["a thread that is not a task's", false, "chat", "worker"],
    ["an ended thread", true, "task:a", "worker"],
    ["an unknown agent", false, "task:a", "ghost"],
  ])("refuses %s", (_, ended, thread, to) => {
    const s = setup([], ended);
    expect(() => s.post(thread, to)).toThrow();
    expect(s.queue.messages).toEqual([]);
  });
});

describe("the server as a sender", () => {
  it("has no inbox", () => {
    expect(hasInbox("server")).toBe(false);
  });

  it("is outside the chat", () => {
    expect(isOutside("server")).toBe(true);
  });

  it("is a node of kind server in the thread graph", () => {
    const graph = threadGraph("t1", [
      aMessage({ from: "server", to: "worker" }),
    ]);
    expect(graph?.nodes.find((n) => n.id === "server")?.kind).toBe("server");
  });
});
