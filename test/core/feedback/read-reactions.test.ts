import { describe, expect, it } from "vitest";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { ReadReactionsCommand } from "../../../src/features/feedback/commands/read-reactions/read-reactions.command.ts";
import { ReadReactionsUseCase } from "../../../src/features/feedback/commands/read-reactions/read-reactions.use-case.ts";
import type { RecordReactionCommand } from "../../../src/features/feedback/commands/record-reaction/record-reaction.command.ts";
import type { Feedback } from "../../../src/features/feedback/domain/model/feedback.ts";
import { capReached } from "../../../src/features/feedback/domain/model/reaction-candidates.ts";
import type {
  ReaderInput,
  ReaderOutput,
  Reading,
} from "../../../src/features/feedback/domain/model/reaction-reading.ts";
import type { ReactionReaderGateway } from "../../../src/features/feedback/ports/out/reaction-reader.gateway.ts";
import {
  aFeedback,
  clock,
  doneTask,
  FakePort,
  FakeReactionReads,
  FakeReactionSettings,
  taskPorts,
} from "./fakes.ts";

const bad: Reading = {
  task: "t_1",
  rating: "bad",
  lesson: "run lint",
  quote: "no",
};

class FakeReader implements ReactionReaderGateway {
  readonly calls: ReaderInput[] = [];
  reading: Reading | null = bad;
  fails = false;
  async read(input: ReaderInput): Promise<ReaderOutput> {
    this.calls.push(input);
    if (this.fails) throw new Error("boom");
    return { reading: this.reading, costUsd: 0.01 };
  }
}

const setup = (enabled = true, dailyCap = 10) => {
  const reads = new FakeReactionReads();
  const reader = new FakeReader();
  const record = new FakePort((_c: RecordReactionCommand): Feedback | null =>
    aFeedback({ source: "reaction" }),
  );
  const lines: string[] = [];
  const { getTask } = taskPorts(doneTask());
  const useCase = new ReadReactionsUseCase(
    new FakeReactionSettings({ enabled, dailyCap, model: "haiku" }),
    reads,
    getTask,
    reader,
    record,
    clock,
    (line) => {
      lines.push(line);
    },
  );
  const read = (
    uuid = "u1",
    at = "2026-01-01T00:10:00.000Z",
    tasks = ["t_1"],
  ) =>
    useCase.execute(
      new ReadReactionsCommand("human", "s1", tasks, [
        { uuid, at, text: "no" },
      ]),
    );
  return { reads, reader, record, lines, read, getTask };
};

describe("ReadReactionsUseCase", () => {
  it("does nothing when disabled", async () => {
    const { reads, reader, read } = setup(false);
    await read();
    expect(reader.calls).toEqual([]);
    expect(reads.claimed.size).toBe(0);
  });

  it("records the rating read and marks the message rated", async () => {
    const { reads, record, read } = setup();
    await read();
    expect(record.calls).toMatchObject([
      {
        caller: "human",
        reaction: {
          taskId: "t_1",
          rating: "bad",
          lesson: "run lint",
          quote: "no",
        },
      },
    ]);
    expect(reads.results).toMatchObject([
      { outcome: "rated", rating: "bad", costUsd: 0.01 },
    ]);
  });

  it("marks a message kept when an explicit rating stands", async () => {
    const { reads, record, read } = setup();
    record.answer = () => null;
    await read();
    expect(reads.results).toMatchObject([{ outcome: "kept" }]);
  });

  it("makes no call for a message with no candidate task", async () => {
    const { reads, reader, read } = setup();
    await read("u1", "2026-01-03T00:00:00.000Z");
    expect(reader.calls).toEqual([]);
    expect(reads.results).toMatchObject([{ outcome: "no_candidate" }]);
  });

  it("marks a discarded answer unread", async () => {
    const { reads, reader, record, read } = setup();
    reader.reading = null;
    await read();
    expect(reads.results).toMatchObject([{ outcome: "unread" }]);
    expect(record.calls).toEqual([]);
  });

  it("records nothing when no rating is read", async () => {
    const { reads, reader, record, read } = setup();
    reader.reading = { ...bad, rating: "none" };
    await read();
    expect(reads.results).toMatchObject([{ outcome: "none" }]);
    expect(record.calls).toEqual([]);
  });

  it("does not reject when the reader throws, and logs it", async () => {
    const { reads, reader, lines, read } = setup();
    reader.fails = true;
    await expect(read()).resolves.toBeUndefined();
    expect(reads.results).toMatchObject([{ outcome: "error" }]);
    expect(lines).toEqual([
      expect.stringMatching(/^feedback: reaction_error:/),
    ]);
  });

  it("skips a task that getTask refuses with a DomainError", async () => {
    const { reads, lines, read, getTask } = setup();
    const answer = getTask.answer;
    getTask.answer = (query) => {
      if (query.id === "t_gone") {
        throw new TaskNotFoundError(query.id, { ofCaller: true });
      }
      return answer(query);
    };
    await read("u1", undefined, ["t_gone", "t_1"]);
    expect(reads.results).toMatchObject([{ outcome: "rated" }]);
    expect(lines).toEqual([]);
  });

  it("logs an error of getTask that is not a DomainError", async () => {
    const { reads, reader, lines, read, getTask } = setup();
    getTask.answer = () => {
      throw new Error("db broke");
    };
    await read();
    expect(lines).toEqual(["feedback: reaction_error: s1:u1: Error: db broke"]);
    expect(reads.results).toMatchObject([{ outcome: "error" }]);
    expect(reader.calls).toEqual([]);
  });

  it("reads a claimed message once", async () => {
    const { reader, read } = setup();
    await read();
    await read();
    expect(reader.calls).toHaveLength(1);
  });

  it("stops at the daily cap and logs it once a day", async () => {
    const { reads, reader, lines, read } = setup(true, 2);
    reads.used = 2;
    await read("u1");
    await read("u2");
    expect(reader.calls).toEqual([]);
    expect(lines).toEqual([capReached(2)]);
  });
});
