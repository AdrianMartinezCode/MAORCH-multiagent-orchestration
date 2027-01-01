// The refusal texts of the feedback routes' request parsing, and the order the
// checks run in, over HTTP.

import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { systemClock } from "../clock.ts";
import { Harness } from "../harness.ts";
import { prolog } from "../prolog.ts";
import { createApp } from "../support/app.ts";
import { addExternal } from "../support/externals.ts";
import { moveTask, seedTask } from "../support/seed-task.ts";

const BASE = "http://127.0.0.1:7777";

let h: Harness;
let app: Hono;
let token: string;

beforeEach(() => {
  h = new Harness();
  h.setup({ writer: [] });
  const agentsDir = join(h.root, "agents");
  app = createApp({
    ids: systemIds,
    clock: systemClock,
    store: h.store,
    agentsDir,
    token: "page-token",
    port: 7777,
    ...prolog(agentsDir),
  });
  token = addExternal(h.store.externals, "term").token;
});
afterEach(() => {
  h.cleanup();
});

async function http(path: string, auth: string, body?: string) {
  const res = await app.request(`${BASE}${path}`, {
    ...(body !== undefined && { method: "POST", body }),
    headers: {
      authorization: `Bearer ${auth}`,
      "content-type": "application/json",
    },
  });
  return { status: res.status, body: await res.json() };
}

const refused = (error: string) => ({ status: 400, body: { error } });

describe("POST /api/tasks/:id/feedback", () => {
  const SHAPE =
    'expected JSON { "rating": "good"|"mixed"|"bad", "categories"?: string[], "comment"?: string, "expected"?: string }';

  const give = (id: string, body: string) =>
    http(`/api/tasks/${id}/feedback`, "page-token", body);

  function finishedTask(): string {
    const t = seedTask(h.store.tasks, {
      agent: "writer",
      requestedBy: "human",
      input: "Draft the intro.",
    });
    moveTask(h.store.tasks, t.id, "working");
    moveTask(h.store.tasks, t.id, "completed", { result: "The draft." });
    return t.id;
  }

  it.each(["null", "[]", '"x"', "5", "{not json"])(
    "refuses the body %s with the expected shape, known task or not",
    async (body) => {
      expect(await give(finishedTask(), body)).toEqual(refused(SHAPE));
      expect(await give("t_00000000", body)).toEqual(refused(SHAPE));
    },
  );

  it("checks the task before the rating", async () => {
    expect(await give("t_00000000", '{"rating":"meh"}')).toEqual({
      status: 404,
      body: { error: "no task t_00000000" },
    });
  });
});

describe("GET /api/feedback?limit=", () => {
  it.each(["-1", "0", "1.5", "abc", "", "0&status=x"])(
    "refuses limit=%s",
    async (limit) => {
      expect(await http(`/api/feedback?limit=${limit}`, "page-token")).toEqual(
        refused("limit must be a positive integer"),
      );
    },
  );
});

describe("POST /external/reactions", () => {
  const BODY = "expected a JSON object { session, tasks, messages }";
  const SESSION = "'session' is not a session id";
  const TASKS = "'tasks' must be a list of at most 50 task ids";
  const MESSAGES = "'messages' must hold 1 to 5 messages";
  const UUID = "each message needs a 'uuid'";
  const AT = "each message needs 'at' as a date";
  const PREV_AT = "'prevAt' must be a date";
  const TEXT = "each message needs its 'text'";
  const LONG = "a message is longer than 1000 characters";

  const message = { uuid: "u1", at: "2026-12-24T12:00:00.000Z", text: "ok" };
  const ok = {
    session: "7f1c2d3e-0000-4000-8000-000000000001",
    tasks: ["t_00000001"],
    messages: [message],
  };
  const withMessage = (patch: object) => ({
    ...ok,
    messages: [{ ...message, ...patch }],
  });
  const six = Array.from({ length: 6 }, () => message);

  const post = (payload: unknown) =>
    http("/external/reactions", token, JSON.stringify(payload));

  it.each<[string, unknown, string]>([
    ["a null body", null, BODY],
    ["an array body", [], BODY],
    ["a string body", "x", BODY],
    ["no session", { ...ok, session: undefined }, SESSION],
    ["a bad session", { ...ok, session: "../x" }, SESSION],
    ["a number as session", { ...ok, session: 5 }, SESSION],
    ["no tasks", { ...ok, tasks: undefined }, TASKS],
    ["tasks that are not a list", { ...ok, tasks: "t_1" }, TASKS],
    ["51 task ids", { ...ok, tasks: Array(51).fill("t_1") }, TASKS],
    ["a number as task id", { ...ok, tasks: [1] }, TASKS],
    ["an empty task id", { ...ok, tasks: [""] }, TASKS],
    ["no messages", { ...ok, messages: undefined }, MESSAGES],
    ["an empty list of messages", { ...ok, messages: [] }, MESSAGES],
    ["6 messages", { ...ok, messages: six }, MESSAGES],
    ["a message that is not an object", { ...ok, messages: ["x"] }, UUID],
    ["a message that is an array", { ...ok, messages: [[]] }, UUID],
    ["no uuid", withMessage({ uuid: undefined }), UUID],
    ["an empty uuid", withMessage({ uuid: "" }), UUID],
    ["a uuid of 201 characters", withMessage({ uuid: "u".repeat(201) }), UUID],
    ["no at", withMessage({ at: undefined }), AT],
    ["an at that is not a date", withMessage({ at: "soon" }), AT],
    ["a prevAt that is not a date", withMessage({ prevAt: "soon" }), PREV_AT],
    ["a number as prevAt", withMessage({ prevAt: 5 }), PREV_AT],
    ["no text", withMessage({ text: undefined }), TEXT],
    ["a blank text", withMessage({ text: "  " }), TEXT],
    [
      "a text of 1001 characters",
      withMessage({ text: "x".repeat(1001) }),
      LONG,
    ],
    ["a text of 1001 spaces", withMessage({ text: " ".repeat(1001) }), TEXT],
    [
      "a bad session before bad tasks",
      { ...ok, session: "../x", tasks: [1] },
      SESSION,
    ],
    [
      "bad tasks before bad messages",
      { ...ok, tasks: [1], messages: [] },
      TASKS,
    ],
    [
      "6 messages before a missing uuid",
      { ...ok, messages: [{ ...message, uuid: undefined }, ...six.slice(1)] },
      MESSAGES,
    ],
    [
      "the first message's at before the second's uuid",
      {
        ...ok,
        messages: [
          { ...message, at: "soon" },
          { ...message, uuid: "" },
        ],
      },
      AT,
    ],
    ["a bad at before a bad text", withMessage({ at: "soon", text: "" }), AT],
  ])("refuses %s", async (_name, payload, error) => {
    expect(await post(payload)).toEqual(refused(error));
  });

  it("accepts a null prevAt", async () => {
    // The server has no reader, which it says on stderr.
    const err = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      expect((await post(withMessage({ prevAt: null }))).status).toBe(202);
    } finally {
      err.mockRestore();
    }
  });
});
