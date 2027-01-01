import { describe, expect, it } from "vitest";
import { AgentNotFoundError } from "../../../src/core/agent/domain/errors/agent-not-found.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { ROLE, stamp, topic } from "./fakes.ts";
import { noteWorld } from "./note-fakes.ts";

const all = { memoryRoot: "/mem", agent: "a1", filter: {} };

describe("ListNotesUseCase", () => {
  it("refuses an unknown agent", () => {
    const { list } = noteWorld();
    expect(() => list.execute({ ...all, agent: "../x" })).toThrow(
      AgentNotFoundError,
    );
  });

  it("lists the legacy topic, then role, then projects", () => {
    const { topics, list } = noteWorld();
    topics.legacy.set("/agents/a1", {
      ...topic("legacy", ["a"]),
      readOnly: true,
    });
    topics.put(ROLE, topic("style", ["b"]));
    topics.folders.push({
      key: "repo",
      dir: "/mem/a1/projects/repo",
      path: "/repo",
    });
    topics.put("/mem/a1/projects/repo", topic("build", ["c"]));
    const notes = list.execute(all).map((f) => f.note);
    expect(notes.map((n) => n.text)).toEqual(["a", "b", "c"]);
    expect(notes[0]?.readOnly).toBe(true);
    expect(notes[2]?.project).toEqual({ key: "repo", path: "/repo" });
  });

  it("keeps only the notes the filter matches", () => {
    const { topics, list } = noteWorld();
    topics.put(ROLE, topic("style", ["a"]));
    topics.put(ROLE, topic("build", ["b"]));
    const found = list.execute({ ...all, filter: { topic: "build" } });
    expect(found.map((f) => f.note.text)).toEqual(["b"]);
  });

  it("takes a note's origin from its msg tag, a message's or a feedback's", () => {
    const { topics, list } = noteWorld();
    topics.put(
      ROLE,
      topic("style", ["a <!-- msg:m1 -->", "b <!-- msg:fb_1 -->"]),
    );
    const notes = list.execute(all).map((f) => f.note);
    expect(notes.map((n) => [n.originTask, n.created])).toEqual([
      [Task.idOf("task:t_1"), "2027-01-01"],
      ["t_2", "2027-01-02"],
    ]);
  });

  it("names the pending change of a note", () => {
    const { topics, changes, list } = noteWorld();
    topics.put(ROLE, topic("style", ["a"]));
    const noteId = list.execute(all)[0]?.note.id ?? "";
    const change = changes.propose({
      ...stamp,
      agent: "a1",
      scope: "role",
      projectKey: null,
      topic: "style",
      noteId,
      op: "delete",
      oldText: "a",
      newText: null,
      proposedBy: "me",
    });
    expect(list.execute(all)[0]?.note.pendingChange).toBe(change.id);
  });
});
