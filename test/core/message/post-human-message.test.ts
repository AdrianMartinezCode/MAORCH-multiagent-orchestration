import { expect, it } from "vitest";
import { UnknownTeamError } from "../../../src/core/agent/domain/errors/unknown-team.error.ts";
import type { CheckAgentExistsPort } from "../../../src/core/agent/ports/in/check-agent-exists.port.ts";
import type { ResolveAddressPort } from "../../../src/core/agent/ports/in/resolve-address.port.ts";
import { PostHumanMessageCommand } from "../../../src/core/message/commands/post-human-message/post-human-message.command.ts";
import { PostHumanMessageUseCase } from "../../../src/core/message/commands/post-human-message/post-human-message.use-case.ts";
import { EmptyMessageError } from "../../../src/core/message/domain/errors/empty-message.error.ts";
import { UnknownRecipientError } from "../../../src/core/message/domain/errors/unknown-recipient.error.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

const teamAddresses: ResolveAddressPort = {
  execute: ({ address }) => {
    if (address === "team:ghosts") {
      throw new UnknownTeamError("unknown team 'ghosts'");
    }
    if (address === "team:dev") return { agent: "lead", team: "dev" };
    return { agent: address };
  },
};

const agents: CheckAgentExistsPort = {
  execute: ({ id }) => id === "worker" || id === "lead",
};

function setup(resolveAddress: ResolveAddressPort = teamAddresses) {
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
  const post = new PostHumanMessageUseCase(
    resolveAddress,
    agents,
    "/repo/agents",
    { shortId: () => "abc" },
    send,
    unitOfWork,
    events,
  );
  return { post, queue, events, log };
}

function thrownBy(work: () => unknown): unknown {
  try {
    work();
  } catch (error) {
    return error;
  }
  throw new Error("nothing was thrown");
}

it("stores a tell from the human to the agent, in a new thread", () => {
  const s = setup();
  const message = s.post.execute(new PostHumanMessageCommand("worker", "hi"));
  expect(message).toStrictEqual({
    id: "m0",
    thread: "t-abc",
    from: "human",
    to: "worker",
    kind: "tell",
    body: "hi",
    hops: 0,
    createdAt: aMessage().createdAt,
  });
  expect(s.queue.messages).toEqual([
    { ...message, status: "queued", attempts: 0 },
  ]);
});

it("starts a new thread when the thread is an empty string", () => {
  const s = setup();
  const message = s.post.execute(
    new PostHumanMessageCommand("worker", "hi", ""),
  );
  expect(message.thread).toBe("t-abc");
});

it("keeps the given thread", () => {
  const s = setup();
  const message = s.post.execute(
    new PostHumanMessageCommand("worker", "hi", "chat"),
  );
  expect(message.thread).toBe("chat");
});

it("sends a team's message to its lead and keeps the team", () => {
  const s = setup();
  const message = s.post.execute(new PostHumanMessageCommand("team:dev", "hi"));
  expect(message).toMatchObject({ to: "lead", team: "dev" });
  expect(s.queue.messages[0]).toMatchObject({ to: "lead", team: "dev" });
});

it("has no team key for a message to an agent", () => {
  const s = setup();
  const message = s.post.execute(new PostHumanMessageCommand("worker", "hi"));
  expect(message).not.toHaveProperty("team");
  expect(Object.keys(message)).not.toContain("team");
});

it("announces the message once, after the unit of work that sent it", () => {
  const s = setup();
  const message = s.post.execute(new PostHumanMessageCommand("worker", "hi"));
  expect(s.events.emitted).toEqual([{ type: "message_queued", message }]);
  expect(s.log).toEqual(["begin", "send", "end", "emit"]);
});

it("refuses an unknown team as an unknown recipient with the same message", () => {
  const s = setup();
  const error = thrownBy(() =>
    s.post.execute(new PostHumanMessageCommand("team:ghosts", "hi")),
  );
  expect(error).toBeInstanceOf(UnknownRecipientError);
  expect(error).toMatchObject({ message: "unknown team 'ghosts'" });
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([]);
});

it("refuses an unknown agent, naming the file it looked for", () => {
  const s = setup();
  const error = thrownBy(() =>
    s.post.execute(new PostHumanMessageCommand("ghost", "hi")),
  );
  expect(error).toBeInstanceOf(UnknownRecipientError);
  expect(error).toMatchObject({
    kind: "not_found",
    message: "unknown agent 'ghost' (no ghost/agent.md in /repo/agents)",
  });
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([]);
});

it("refuses a blank body", () => {
  const s = setup();
  const error = thrownBy(() =>
    s.post.execute(new PostHumanMessageCommand("worker", " \n\t ")),
  );
  expect(error).toBeInstanceOf(EmptyMessageError);
  expect(error).toMatchObject({
    kind: "invalid",
    message: "message body is empty",
  });
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([]);
});

it("checks for an unknown agent before a blank body", () => {
  const s = setup();
  expect(() =>
    s.post.execute(new PostHumanMessageCommand("ghost", " ")),
  ).toThrow(UnknownRecipientError);
});

it("passes any other resolve error through unchanged", () => {
  const broken = new Error("disk on fire");
  const s = setup({
    execute: () => {
      throw broken;
    },
  });
  const error = thrownBy(() =>
    s.post.execute(new PostHumanMessageCommand("worker", "hi")),
  );
  expect(error).toBe(broken);
});
