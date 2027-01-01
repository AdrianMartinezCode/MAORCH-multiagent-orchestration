import { expect, it } from "vitest";
import { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import { CancelThreadCommand } from "../../../src/core/engine/cancel-thread/cancel-thread.command.ts";
import { CancelThreadUseCase } from "../../../src/core/engine/cancel-thread/cancel-thread.use-case.ts";
import { CANCELLED } from "../../../src/core/engine/running-turn.registry.ts";
import type { EndedThread } from "../../../src/core/message/domain/model/ended-thread.ts";
import type { AnnounceEndedThreadsPort } from "../../../src/core/message/ports/in/announce-ended-threads.port.ts";
import type { EndThreadPort } from "../../../src/core/message/ports/in/end-thread.port.ts";
import type { Question } from "../../../src/core/question/domain/model/question.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import type {
  CancelledThreadTask,
  CancelThreadTaskPort,
} from "../../../src/core/task/ports/in/cancel-thread-task.port.ts";
import { aMessage } from "../fakes/a-message.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";

const at = "2026-01-01T00:00:00.000Z";
const asked = { agent: "writer", thread: "t1", messageId: "m1" };

const approval = Approval.create(
  { ...asked, id: "a1", action: "tool:Bash", args: {}, key: "k", rule: "r" },
  at,
);
const question: Question = {
  ...asked,
  id: "q1",
  question: "which?",
  options: [],
  multiple: false,
  status: "pending",
  createdAt: at,
};

const own: EndedThread = {
  thread: "t1",
  ids: ["m1", "m2"],
  approvals: [approval],
  questions: [],
};
const subtask: EndedThread = {
  thread: "task:t_2",
  ids: ["m3"],
  approvals: [approval],
  questions: [question],
};

const notice = aMessage({ id: "n1", to: "boss" });

const setup = (
  task: () => CancelledThreadTask = () => ({ notice, subtasks: [subtask] }),
) => {
  const log: unknown[][] = [];
  const cancelled = new Set<string>();
  const unitOfWork: UnitOfWork = {
    run: (work) => {
      log.push(["begin"]);
      const before = [...cancelled];
      try {
        const result = work();
        log.push(["end"]);
        return result;
      } catch (error) {
        cancelled.clear();
        for (const id of before) cancelled.add(id);
        throw error;
      }
    },
  };
  const endThread: EndThreadPort = {
    execute: ({ thread, reason }) => {
      log.push(["end thread", thread, reason]);
      for (const id of own.ids) cancelled.add(id);
      return own;
    },
  };
  const cancelThreadTask: CancelThreadTaskPort = {
    execute: ({ thread }) => {
      log.push(["cancel thread task", thread]);
      return task();
    },
  };
  const announce: AnnounceEndedThreadsPort = {
    execute: ({ ended }) => {
      log.push(["announce", ended]);
    },
  };
  const events = new RecordingEvents((body) => log.push(["publish", body]));
  const runningTurns = {
    abort: (ids: readonly string[]) => {
      log.push(["abort", ids]);
      return 1;
    },
  };
  const ports = [
    unitOfWork,
    endThread,
    cancelThreadTask,
    announce,
    events,
  ] as const;
  return { log, cancelled, ports, runningTurns };
};

const command = new CancelThreadCommand("t1");

it("ends the thread and its task in one unit of work, then stops turns, publishes and announces", () => {
  const { log, ports, runningTurns } = setup();
  new CancelThreadUseCase(...ports, runningTurns).execute(command);
  expect(log).toStrictEqual([
    ["begin"],
    ["end thread", "t1", CANCELLED],
    ["cancel thread task", "t1"],
    ["end"],
    ["abort", ["m1", "m2"]],
    ["publish", { type: "message_queued", message: notice }],
    ["announce", [own, subtask]],
  ]);
});

it("publishes nothing when there is no notice", () => {
  const { log, ports } = setup(() => ({ notice: null, subtasks: [] }));
  new CancelThreadUseCase(...ports).execute(command);
  expect(log.map(([step]) => step)).toEqual([
    "begin",
    "end thread",
    "cancel thread task",
    "end",
    "announce",
  ]);
});

it("cancels nothing, stops no turn and tells nobody when cancelling the task fails", () => {
  const { log, cancelled, ports, runningTurns } = setup(() => {
    throw new Error("task store down");
  });
  const useCase = new CancelThreadUseCase(...ports, runningTurns);
  expect(() => useCase.execute(command)).toThrow("task store down");
  expect([...cancelled]).toEqual([]);
  expect(log.map(([step]) => step)).toEqual([
    "begin",
    "end thread",
    "cancel thread task",
  ]);
});

it("returns its own message ids, the turns stopped and all that was dismissed", () => {
  const { ports, runningTurns } = setup();
  const useCase = new CancelThreadUseCase(...ports, runningTurns);
  expect(useCase.execute(command)).toStrictEqual({
    messageIds: ["m1", "m2"],
    stopped: 1,
    dismissed: 3,
  });
});

it("cancels without running turns and reports none stopped", () => {
  const { log, ports } = setup();
  expect(new CancelThreadUseCase(...ports).execute(command)).toStrictEqual({
    messageIds: ["m1", "m2"],
    stopped: 0,
    dismissed: 3,
  });
  expect(log.map(([step]) => step)).toEqual([
    "begin",
    "end thread",
    "cancel thread task",
    "end",
    "publish",
    "announce",
  ]);
});
