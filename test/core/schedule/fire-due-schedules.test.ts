import { expect, it } from "vitest";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { LineSkippedSchedulePublisher } from "../../../src/adapters/out/system/line-skipped-schedule.publisher.ts";
import type { CheckAgentExistsPort } from "../../../src/core/agent/ports/in/check-agent-exists.port.ts";
import { FireDueScheduleUseCase } from "../../../src/core/schedule/commands/fire-due-schedule/fire-due-schedule.use-case.ts";
import { FireDueSchedulesCommand } from "../../../src/core/schedule/commands/fire-due-schedules/fire-due-schedules.command.ts";
import { FireDueSchedulesUseCase } from "../../../src/core/schedule/commands/fire-due-schedules/fire-due-schedules.use-case.ts";
import type { Schedule } from "../../../src/core/schedule/domain/model/schedule.ts";
import type { IdGenerator } from "../../../src/core/shared/id.generator.ts";
import type { Repositories } from "../../../src/main/repositories.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeScheduleRepository } from "../fakes/fake-schedule.repository.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

const START = "2030-01-01T12:00:00.000Z";
const TWO_HOURS_AGO = "2030-01-01T10:00:00.000Z";

const checkAgentExists: CheckAgentExistsPort = {
  execute: ({ id }) => id === "worker",
};

const ids: IdGenerator = {
  uuid: () => "uuid",
  shortId: () => "abc",
  taskId: () => "t_1",
  approvalId: () => "00000001",
  token: () => "token",
  sameToken: (given, token) => given === token,
};

/** Moves a minute on each time it is read. */
class TickingClock extends FakeClock {
  reads = 0;

  override now(): number {
    this.reads += 1;
    const at = this.time;
    this.time += 60_000;
    return at;
  }
}

const hourly = (name: string, to = "worker"): Schedule => ({
  name,
  to,
  body: `do ${name}`,
  every: { n: 1, unit: "h" },
});

/** `broken`: the queue refuses every message. */
function setup({ broken = false } = {}) {
  const schedules = new FakeScheduleRepository();
  const store: Pick<Repositories, "schedules" | "transaction"> = {
    schedules,
    transaction: <T>(work: () => T): T => work(),
  };
  const queue = new InMemoryMessageQueue();
  const clock = new TickingClock();
  clock.time = Date.parse(START);
  const warnings: string[] = [];
  const fireDueSchedules = new FireDueSchedulesUseCase(
    new FireDueScheduleUseCase(
      store.schedules,
      checkAgentExists,
      ids,
      sendMessageInto(queue, {
        enqueue: (m) => {
          if (broken) throw new Error("queue is broken");
          queue.enqueue(m);
        },
      }),
      new SqliteUnitOfWork(store),
      new RecordingEvents(),
    ),
    clock,
    new LineSkippedSchedulePublisher((line) => warnings.push(line)),
  );
  const fire = (due: readonly Schedule[], now?: Date) =>
    fireDueSchedules.execute(new FireDueSchedulesCommand(due, now));
  return { fire, schedules, clock, warnings };
}

it("returns the number of schedules fired", () => {
  const s = setup();
  for (const name of ["a", "b", "c"]) {
    s.schedules.setFired(name, TWO_HOURS_AGO);
  }

  const fired = s.fire(
    [hourly("a"), hourly("b", "ghost"), hourly("c"), hourly("new")],
    new Date(START),
  );

  expect(fired).toBe(2);
});

it("warns about each skipped schedule, in order", () => {
  const s = setup();
  s.schedules.setFired("z", TWO_HOURS_AGO);
  s.schedules.setFired("a", TWO_HOURS_AGO);

  s.fire([hourly("z", "ghost"), hourly("a", "phantom")], new Date(START));

  expect(s.warnings).toEqual([
    "schedule z: unknown agent 'ghost', skipped",
    "schedule a: unknown agent 'phantom', skipped",
  ]);
});

it("prints an earlier schedule's warning when a later send fails", () => {
  const s = setup({ broken: true });
  s.schedules.setFired("a", TWO_HOURS_AGO);
  s.schedules.setFired("b", TWO_HOURS_AGO);

  expect(() =>
    s.fire([hourly("a", "ghost"), hourly("b")], new Date(START)),
  ).toThrow("queue is broken");
  expect(s.warnings).toEqual(["schedule a: unknown agent 'ghost', skipped"]);
});

it("reads the clock once for all schedules when no time is given", () => {
  const s = setup();
  s.schedules.setFired("a", TWO_HOURS_AGO);

  expect(s.fire([hourly("a"), hourly("b")])).toBe(1);

  expect(s.clock.reads).toBe(1);
  expect(s.schedules.lastFired("a")).toBe(START);
  expect(s.schedules.lastFired("b")).toBe(START);
});
