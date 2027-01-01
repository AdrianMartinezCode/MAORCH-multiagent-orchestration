import { expect, it } from "vitest";
import type { CheckAgentExistsPort } from "../../../src/core/agent/ports/in/check-agent-exists.port.ts";
import { PostWebhookMessageCommand } from "../../../src/core/message/commands/post-webhook-message/post-webhook-message.command.ts";
import { PostWebhookMessageUseCase } from "../../../src/core/message/commands/post-webhook-message/post-webhook-message.use-case.ts";
import { UnknownRecipientError } from "../../../src/core/message/domain/errors/unknown-recipient.error.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

const agents: CheckAgentExistsPort = {
  execute: ({ id }) => id === "worker",
};

function setup() {
  const log: string[] = [];
  const queue = new InMemoryMessageQueue();
  const events = new RecordingEvents(() => log.push("emit"));
  const unitOfWork: UnitOfWork = {
    run: <T>(work: () => T): T => {
      log.push("begin");
      const out = work();
      log.push("end");
      return out;
    },
  };
  const send = sendMessageInto(queue, {
    enqueue: (m) => {
      log.push("send");
      queue.enqueue(m);
    },
  });
  const post = new PostWebhookMessageUseCase(
    agents,
    { shortId: () => "abc" },
    send,
    unitOfWork,
    events,
  );
  return { post, queue, events, log };
}

it("stores an event from the source to the agent, in a new thread", () => {
  const s = setup();
  const message = s.post.execute(
    new PostWebhookMessageCommand("github", "worker", "pushed"),
  );
  expect(message).toStrictEqual({
    id: "m0",
    thread: "t-abc",
    from: "source:github",
    to: "worker",
    kind: "event",
    body: "pushed",
    hops: 0,
    createdAt: aMessage().createdAt,
  });
  expect(s.queue.messages).toEqual([
    { ...message, status: "queued", attempts: 0 },
  ]);
});

it("keeps an empty body as given", () => {
  const s = setup();
  const message = s.post.execute(
    new PostWebhookMessageCommand("github", "worker", ""),
  );
  expect(message.body).toBe("");
  expect(s.queue.messages[0]?.body).toBe("");
});

it("announces the message once, after the unit of work that sent it", () => {
  const s = setup();
  const message = s.post.execute(
    new PostWebhookMessageCommand("github", "worker", "pushed"),
  );
  expect(s.events.emitted).toEqual([{ type: "message_queued", message }]);
  expect(s.log).toEqual(["begin", "send", "end", "emit"]);
});

it("refuses an unknown agent", () => {
  const s = setup();
  const post = () =>
    s.post.execute(new PostWebhookMessageCommand("github", "ghost", "pushed"));
  expect(post).toThrow(UnknownRecipientError);
  expect(post).toThrow(/^unknown agent 'ghost'$/);
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([]);
});
