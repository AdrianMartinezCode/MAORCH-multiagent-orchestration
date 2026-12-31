import { expect, it } from "vitest";
import type { ThreadSummary } from "../../../src/core/message/domain/model/thread.ts";
import { ListThreadsQuery } from "../../../src/core/message/queries/list-threads/list-threads.query.ts";
import { ListThreadsUseCase } from "../../../src/core/message/queries/list-threads/list-threads.use-case.ts";
import { InMemoryThreadReader } from "../fakes/in-memory-thread.reader.ts";

const aSummary = (id: string): ThreadSummary => ({
  id,
  root: "human",
  title: "go",
  messages: 1,
  lastAt: "2026-01-01T00:00:00.000Z",
  active: 0,
  activeAgents: [],
  needsYou: 0,
  failed: false,
});

it("returns the reader's threads in its order", () => {
  const threads = new InMemoryThreadReader();
  threads.summaries.push(aSummary("t-2"), aSummary("t-1"));
  const list = new ListThreadsUseCase(threads);
  expect(list.execute(new ListThreadsQuery(10))).toEqual([
    aSummary("t-2"),
    aSummary("t-1"),
  ]);
});

it("returns at most the limit", () => {
  const threads = new InMemoryThreadReader();
  threads.summaries.push(aSummary("t-2"), aSummary("t-1"));
  const list = new ListThreadsUseCase(threads);
  expect(list.execute(new ListThreadsQuery(1))).toEqual([aSummary("t-2")]);
});
