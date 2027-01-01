// Pins what the two cancel routes answer; test/cancel.test.ts holds the rest.

import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { systemClock } from "../../clock.ts";
import { Harness } from "../../harness.ts";
import { prolog, RULES_DIR } from "../../prolog.ts";
import { createApp } from "../../support/app.ts";
import { taskPorts } from "../../support/tasks.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
  h.setup({});
});
afterEach(() => h.cleanup());

const post = (path: string) =>
  createApp({
    ids: systemIds,
    clock: systemClock,
    store: h.store,
    agentsDir: join(h.root, "agents"),
    token: "t",
    port: 7777,
    rulesDir: RULES_DIR,
    ...prolog(join(h.root, "agents")),
  }).request(`http://127.0.0.1:7777/api/${path}/cancel`, {
    method: "POST",
    headers: { authorization: "Bearer t" },
  });

describe("POST /api/threads/:id/cancel", () => {
  it("answers 404 with the unknown thread's name", async () => {
    const res = await post("threads/x");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "no thread 'x'" });
  });
});

describe("POST /api/tasks/:id/cancel", () => {
  it("answers the task as it is after the cancel", async () => {
    taskPorts(h.store).applyTaskChanges.execute(
      new ApplyTaskChangesCommand([
        {
          op: "create",
          id: "task-1",
          agent: "planner",
          input: "go",
          requestedBy: "human",
        },
      ]),
    );
    const res = await post("tasks/task-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: "task-1",
      state: "canceled",
    });
  });

  it("answers 404 for an unknown task", async () => {
    const res = await post("tasks/x");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "no such task" });
  });
});
