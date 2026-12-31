import { expect, it } from "vitest";
import type { CheckAgentExistsPort } from "../../../src/core/agent/ports/in/check-agent-exists.port.ts";
import { FireDueSchedulesCommand } from "../../../src/core/schedule/commands/fire-due-schedules/fire-due-schedules.command.ts";
import { FireDueSchedulesUseCase } from "../../../src/core/schedule/commands/fire-due-schedules/fire-due-schedules.use-case.ts";
import type { Schedule } from "../../../src/core/schedule/domain/model/schedule.ts";
import type { ScheduleRepository } from "../../../src/core/schedule/ports/out/schedule.repository.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { aMessage } from "../fakes/a-message.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeScheduleRepository } from "../fakes/fake-schedule.repository.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

const NOW = "2030-01-01T12:00:00.000Z";
const HALF_AN_HOUR_AGO = "2030-01-01T11:30:00.000Z";
const TWO_HOURS_AGO = "2030-01-01T10:00:00.000Z";

const agents: CheckAgentExistsPort = {
  execute: ({ id }) => id === "worker" || id === "helper",
};

const hourly = (name: string, to = "worker"): Schedule => ({
  name,
  to,
  body: `do ${name}`,
  every: { n: 1, unit: "h" },
});

/** `broken` is an agent whose message the queue refuses with `boom`. */
function setup(broken?: string) {
  const log: string[] = [];
  const boom = new Error("queue is broken");
  const stored = new FakeScheduleRepository();
  const schedules: ScheduleRepository = {
    lastFired: (name) => stored.lastFired(name),
    setFired: (name, at) => {
      log.push(`set ${name}`);
      stored.setFired(name, at);
    },
  };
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
      if (m.to === broken) throw boom;
      log.push(`send ${m.to}`);
      queue.enqueue(m);
    },
  });
  let threads = 0;
  const clock = new FakeClock();
  const useCase = new FireDueSchedulesUseCase(
    schedules,
    agents,
    { shortId: () => `s${++threads}` },
    send,
    unitOfWork,
    events,
    clock,
  );
  const fire = (list: Schedule[], now: Date | undefined = new Date(NOW)) =>
    useCase.execute(new FireDueSchedulesCommand(list, now));
  return { useCase, fire, stored, queue, events, clock, log, boom };
}

const thrownBy = (work: () => unknown): unknown => {
  try {
    work();
  } catch (error) {
    return error;
  }
  return undefined;
};

it("starts the clock of a schedule seen for the first time without firing", () => {
  const s = setup();

  expect(s.fire([hourly("report")])).toStrictEqual({ fired: 0, skipped: [] });
  expect(s.stored.lastFired("report")).toBe(NOW);
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([]);
});

it("writes nothing for a schedule that is not yet due", () => {
  const s = setup();
  s.stored.setFired("report", HALF_AN_HOUR_AGO);

  expect(s.fire([hourly("report")])).toStrictEqual({ fired: 0, skipped: [] });
  expect(s.stored.lastFired("report")).toBe(HALF_AN_HOUR_AGO);
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([]);
  expect(s.log).toEqual([]);
});

it("fires a due schedule as a tell from the schedule in a new thread", () => {
  const s = setup();
  s.stored.setFired("report", TWO_HOURS_AGO);
  const message = {
    id: "m0",
    thread: "t-s1",
    from: "schedule:report",
    to: "worker",
    kind: "tell",
    body: "do report",
    hops: 0,
    createdAt: aMessage().createdAt,
  };

  expect(s.fire([hourly("report")])).toStrictEqual({ fired: 1, skipped: [] });
  expect(s.queue.messages).toEqual([
    { ...message, status: "queued", attempts: 0 },
  ]);
  expect(s.stored.lastFired("report")).toBe(NOW);
  expect(s.events.emitted).toEqual([{ type: "message_queued", message }]);
});

it("gives each firing its own thread", () => {
  const s = setup();
  s.stored.setFired("a", TWO_HOURS_AGO);
  s.stored.setFired("b", TWO_HOURS_AGO);

  expect(s.fire([hourly("a"), hourly("b")]).fired).toBe(2);
  expect(s.queue.messages.map((m) => m.thread)).toEqual(["t-s1", "t-s2"]);
});

it("uses the clock's time when the command has none", () => {
  const s = setup();
  s.clock.time = Date.parse(NOW);
  s.stored.setFired("report", TWO_HOURS_AGO);

  const out = s.useCase.execute(
    new FireDueSchedulesCommand([hourly("report"), hourly("new")]),
  );

  expect(out).toStrictEqual({ fired: 1, skipped: [] });
  expect(s.stored.lastFired("report")).toBe(NOW);
  expect(s.stored.lastFired("new")).toBe(NOW);
});

it("skips a due schedule for an unknown agent and moves its clock on", () => {
  const s = setup();
  s.stored.setFired("report", TWO_HOURS_AGO);

  expect(s.fire([hourly("report", "ghost")])).toStrictEqual({
    fired: 0,
    skipped: [{ name: "report", agent: "ghost" }],
  });
  expect(s.stored.lastFired("report")).toBe(NOW);
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([]);
});

it("lists the skipped schedules in the schedules' order", () => {
  const s = setup();
  for (const name of ["z", "ok", "a"]) s.stored.setFired(name, TWO_HOURS_AGO);

  const out = s.fire([
    hourly("z", "ghost"),
    hourly("ok"),
    hourly("a", "phantom"),
  ]);

  expect(out).toStrictEqual({
    fired: 1,
    skipped: [
      { name: "z", agent: "ghost" },
      { name: "a", agent: "phantom" },
    ],
  });
});

it("does not report an unknown agent on a schedule seen for the first time", () => {
  const s = setup();

  expect(s.fire([hourly("report", "ghost")])).toStrictEqual({
    fired: 0,
    skipped: [],
  });
  expect(s.stored.lastFired("report")).toBe(NOW);
});

it("fires each schedule in a unit of work of its own and announces after it", () => {
  const s = setup();
  s.stored.setFired("a", TWO_HOURS_AGO);
  s.stored.setFired("b", TWO_HOURS_AGO);

  s.fire([hourly("a"), hourly("b", "helper")]);

  expect(s.log).toEqual([
    "begin",
    "set a",
    "send worker",
    "end",
    "emit",
    "begin",
    "set b",
    "send helper",
    "end",
    "emit",
  ]);
});

it("keeps what earlier schedules did when a later one fails", () => {
  const s = setup("helper");
  s.stored.setFired("a", TWO_HOURS_AGO);
  s.stored.setFired("b", TWO_HOURS_AGO);

  const error = thrownBy(() => s.fire([hourly("a"), hourly("b", "helper")]));

  expect(error).toBe(s.boom);
  expect(s.queue.messages.map((m) => m.from)).toEqual(["schedule:a"]);
  expect(s.events.emitted).toHaveLength(1);
  expect(s.stored.lastFired("a")).toBe(NOW);
});
