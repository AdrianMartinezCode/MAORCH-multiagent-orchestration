import { expect, it } from "vitest";
import { SendMessageCommand } from "../../../src/core/message/commands/send-message/send-message.command.ts";
import { SendMessageUseCase } from "../../../src/core/message/commands/send-message/send-message.use-case.ts";
import type {
  Message,
  NewMessage,
} from "../../../src/core/message/domain/model/message.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";

const given: NewMessage = {
  thread: "chat",
  from: "boss",
  to: "worker",
  kind: "task",
  body: "go",
  hops: 2,
};

const at = "2026-03-04T05:06:07.000Z";

function setup() {
  const stored: Message[] = [];
  const calls: string[] = [];
  const send = new SendMessageUseCase(
    { enqueue: (m) => void stored.push(m) },
    {
      uuid: () => {
        calls.push("uuid");
        return "id-1";
      },
    },
    {
      now: () => {
        calls.push("now");
        return Date.parse(at);
      },
    },
  );
  return { send, stored, calls };
}

it("stores exactly the message it returns, with a new id and the clock's time", () => {
  const s = setup();
  const message = s.send.execute(new SendMessageCommand(given));
  expect(message).toStrictEqual({ ...given, id: "id-1", createdAt: at });
  expect(s.stored).toStrictEqual([message]);
});

it("takes the id before the time", () => {
  const s = setup();
  s.send.execute(new SendMessageCommand(given));
  expect(s.calls).toEqual(["uuid", "now"]);
});

it("keeps the optional fields", () => {
  const s = setup();
  const optional = { cause: "m0", replyTo: "m9", team: "dev" };
  const message = s.send.execute(
    new SendMessageCommand({ ...given, ...optional }),
  );
  expect(message).toMatchObject(optional);
  expect(s.stored[0]).toMatchObject(optional);
});

it("calls nothing on the queue but enqueue", () => {
  const used: (string | symbol)[] = [];
  const queue = new Proxy(new InMemoryMessageQueue(), {
    get: (target, name) => {
      used.push(name);
      return name === "enqueue"
        ? target.enqueue.bind(target)
        : Reflect.get(target, name);
    },
  });
  new SendMessageUseCase(
    queue,
    { uuid: () => "id-1" },
    { now: () => Date.parse(at) },
  ).execute(new SendMessageCommand(given));
  expect(used).toEqual(["enqueue"]);
});
