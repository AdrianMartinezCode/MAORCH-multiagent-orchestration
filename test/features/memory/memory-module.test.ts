import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { RememberNoteCommand } from "../../../src/features/memory/commands/remember-note/remember-note.command.ts";
import { ListNotesQuery } from "../../../src/features/memory/queries/list-notes/list-notes.query.ts";
import { RecallTopicQuery } from "../../../src/features/memory/queries/recall-topic/recall-topic.query.ts";
import { wireFeatures } from "../../../src/main/features.ts";
import { fsProject } from "../../support/agents.ts";
import { featuresApi } from "../../support/tasks.ts";

let root: string;
let store: SqliteDatabase;

beforeEach(() => {
  wireFeatures();
  root = mkdtempSync(join(tmpdir(), "memory-module-"));
  mkdirSync(join(root, "agents", "builder"), { recursive: true });
  writeFileSync(
    join(root, "agents", "builder", "agent.md"),
    "---\nmodel: default\ncan_message: []\n---\nYou are builder.\n",
  );
  store = new SqliteDatabase(":memory:");
});
afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const world = () => {
  const memoryRoot = join(root, "mem");
  const project = fsProject(join(root, "agents"));
  const { memory } = featuresApi({ store, project, memoryRoot });
  const turn = {
    agent: { id: "builder", workspace: root },
    thread: "t1",
    memoryRoot,
  };
  return { memory, turn, memoryRoot };
};

describe("featureUseCases().memory", () => {
  it("reads back a role note it remembered", () => {
    const { memory, turn } = world();
    memory.rememberNote.execute(
      new RememberNoteCommand(turn, "role", "testing", "run vitest", {
        description: "How tests run",
      }),
    );
    const topic = memory.recallTopic.execute(
      new RecallTopicQuery(turn, "role", "testing"),
    );
    expect(topic.notes).toEqual(["run vitest"]);
  });

  it("gives a tagged note the task and time of the stored message", () => {
    const { memory, turn, memoryRoot } = world();
    store.enqueue({
      id: "m1",
      thread: "task:t_1",
      from: "human",
      to: "builder",
      kind: "tell",
      body: "hi",
      hops: 0,
      createdAt: "2027-01-01T00:00:00.000Z",
    });
    memory.rememberNote.execute(
      new RememberNoteCommand(turn, "role", "testing", "run vitest", {
        description: "How tests run",
        tag: "m1",
      }),
    );
    const [found] = memory.listNotes.execute(
      new ListNotesQuery(memoryRoot, "builder"),
    );
    expect(found?.note).toMatchObject({
      originTask: "t_1",
      created: "2027-01-01T00:00:00.000Z",
    });
  });
});
