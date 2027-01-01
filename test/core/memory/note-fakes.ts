import { FindNoteUseCase } from "../../../src/features/memory/queries/find-note/find-note.use-case.ts";
import { ListNotesUseCase } from "../../../src/features/memory/queries/list-notes/list-notes.use-case.ts";
import { FakeNoteChanges, FakeTopics, ROLE, topic } from "./fakes.ts";

export function noteWorld() {
  const topics = new FakeTopics();
  const changes = new FakeNoteChanges();
  const list = new ListNotesUseCase(
    topics,
    changes,
    { execute: (q) => q.id === "a1" },
    {
      get: (id) =>
        id === "m1" ? { thread: "task:t_1", createdAt: "2027-01-01" } : null,
    },
    {
      get: (id) =>
        id === "fb_1" ? { taskId: "t_2", createdAt: "2027-01-02" } : null,
    },
    "/agents",
  );
  const find = new FindNoteUseCase(list);
  return { topics, changes, list, find };
}

export function oneNote(line = "old <!-- msg:m1 -->") {
  const world = noteWorld();
  world.topics.put(ROLE, topic("style", [line, "other"]));
  const [found] = world.list.execute({
    memoryRoot: "/mem",
    agent: "a1",
    filter: {},
  });
  return { ...world, noteId: found?.note.id ?? "" };
}
