import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import type { LiveEventBody } from "../../../src/core/shared/live-event.ts";
import { PublishingRunRepository } from "../../../src/features/workflows/adapters/out/core/publishing-run.repository.ts";
import { SqliteRunRepository } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-run.repository.ts";
import { attempt, graphRevision, storedRun } from "./support/stored-runs.ts";

describe("PublishingRunRepository", () => {
  let db: ReturnType<typeof openDatabase>;
  let repo: PublishingRunRepository;
  let heard: LiveEventBody[];

  beforeEach(() => {
    db = openDatabase(":memory:");
    heard = [];
    repo = new PublishingRunRepository(new SqliteRunRepository(db), {
      publish: (body) => {
        expect(db.inTransaction).toBe(false);
        heard.push(body);
      },
    });
  });

  afterEach(() => {
    db.close();
  });

  const run = storedRun();
  const opened = async () => {
    repo.open(run, graphRevision());
    await Promise.resolve();
    heard.length = 0;
  };
  const event = (counter: number) => ({
    type: "workflow_run_changed",
    run: run.id,
    counter,
    status: "open",
    task: run.ownerTask,
  });

  it("speaks once after a commit of several writes, also a nested one", async () => {
    db.transaction(() => {
      db.transaction(() => repo.open(run, graphRevision()))();
      repo.addAttempt(attempt());
      repo.save(run);
    })();
    expect(heard).toEqual([]);
    await Promise.resolve();
    expect(heard).toEqual([event(run.counter + 1)]);
  });

  it("speaks for a change of a step alone, with the same counter", async () => {
    await opened();
    repo.addAttempt(attempt());
    await Promise.resolve();
    expect(heard).toEqual([event(run.counter)]);
  });

  it("is silent for a run whose start was undone, and for a stale save", async () => {
    expect(() =>
      db.transaction(() => {
        repo.open(run, graphRevision());
        throw new Error("undone");
      })(),
    ).toThrow("undone");
    await Promise.resolve();
    expect(heard).toEqual([]);

    await opened();
    expect(repo.save({ ...run, counter: run.counter + 5 })).toBe(false);
    await Promise.resolve();
    expect(heard).toEqual([]);
  });
});
