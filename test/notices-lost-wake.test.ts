// A wake the session never showed is told by the next waiter (ADR 0174), also
// when its task was the last one followed or the server was down in between.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  waitNoticesCommand,
  wakeFile,
} from "../src/adapters/in/cli/subscription/notices-command.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import { systemClock } from "./clock.ts";
import { Harness, text } from "./harness.ts";
import { prolog } from "./prolog.ts";
import { createApp } from "./support/app.ts";
import { addExternal } from "./support/externals.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { subscribe } from "./support/subscriptions.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

/** A session that followed one task, now completed, and its waiter. */
function world() {
  h.setup({ planner: [], writer: [[text("Drafted.")]] });
  const agentsDir = join(h.root, "agents");
  const app = createApp({
    ids: systemIds,
    clock: systemClock,
    store: h.store,
    agentsDir,
    token: "page-token",
    port: 7777,
    taskPollMs: 10,
    ...prolog(agentsDir),
  });
  const token = addExternal(h.store.externals, "term").token;
  mkdirSync(join(h.root, "data", "externals"), { recursive: true });
  writeFileSync(join(h.root, "data", "externals", "term.token"), `${token}\n`);
  seedTask(h.store.tasks, {
    id: "t_1",
    agent: "writer",
    requestedBy: "external:term",
    input: "Draft.",
  });
  subscribe(
    h.store,
    { caller: "external:term", session: "sess-a" },
    "task:t_1",
  );
  moveTask(h.store.tasks, "t_1", "working");
  moveTask(h.store.tasks, "t_1", "completed", { result: "Done." });
  const transcript = join(h.root, "transcript.jsonl");
  writeFileSync(transcript, '{"type":"user"}\n');
  const up: typeof fetch = async (url, init) =>
    app.request(String(url), init as RequestInit);
  const wait = async (via = up) => {
    const errs: string[] = [];
    const code = await waitNoticesCommand("term", 7777, {
      err: (t) => errs.push(t),
      fetch: via,
      root: h.root,
      stdin: JSON.stringify({
        session_id: "sess-a",
        hook_event_name: "Stop",
        transcript_path: transcript,
      }),
      retryMs: 1,
      deadlineMs: 300,
    });
    return { code, told: errs.join("").includes("t_1") };
  };
  return { wait };
}

it("tells the lost wake of the session's last followed task again, once", async () => {
  const { wait } = world();
  expect(await wait()).toEqual({ code: 2, told: true });
  // The woken turn never ran: the transcript has no wake line.
  expect(await wait()).toEqual({ code: 2, told: true });
  expect(await wait()).toEqual({ code: 0, told: false });
});

it.each([
  [
    "is down",
    async () => {
      throw new Error("ECONNREFUSED");
    },
  ],
  ["refuses the token", async () => new Response("no", { status: 401 })],
])("keeps the lost wake while the server %s", async (_, answer) => {
  const { wait } = world();
  expect(await wait()).toEqual({ code: 2, told: true });
  expect(await wait(answer)).toEqual({ code: 0, told: false });
  expect(existsSync(join(h.root, wakeFile("sess-a")))).toBe(true);
  expect(await wait()).toEqual({ code: 2, told: true });
});
