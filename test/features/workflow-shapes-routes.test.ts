// The routes of the workflow shapes, end to end on a real SQLite file.
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { systemClock } from "../clock.ts";
import {
  defaultsFolder,
  outerOn,
  readDefaultsFrom,
} from "../core/workflows/support/default-shapes.ts";
import { content } from "../core/workflows/support/shape-use-cases.ts";
import { Harness } from "../harness.ts";
import { prolog } from "../prolog.ts";
import { createApp } from "../support/app.ts";

let h: Harness;
let files: ReturnType<typeof defaultsFolder>;
beforeEach(() => {
  h = new Harness();
  h.writeAgent("builder", []);
  files = defaultsFolder();
  readDefaultsFrom(files.folder);
});
afterEach(() => {
  vi.restoreAllMocks();
  h.cleanup();
  files.dispose();
});

async function send(
  method: string,
  path: string,
  body?: unknown,
  token: string | null = "page-token",
) {
  const agentsDir = join(h.root, "agents");
  const app = createApp({
    ids: systemIds,
    clock: systemClock,
    store: h.store,
    agentsDir,
    token: "page-token",
    port: 7777,
    ...prolog(agentsDir),
  });
  const res = await app.request(
    `http://127.0.0.1:7777/api/workflow-shapes${path}`,
    {
      method,
      headers: {
        "content-type": "application/json",
        ...(token !== null && { authorization: `Bearer ${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    },
  );
  const text = await res.text();
  return {
    status: res.status,
    // A route that is not there answers with plain text.
    body: text.startsWith("{") ? JSON.parse(text) : text,
  };
}

const create = (extra: Record<string, unknown> = {}, scope?: string) =>
  send("POST", "", { shape: content(extra), ...(scope && { scope }) });

const names = async (query = "") =>
  (await send("GET", query)).body.shapes?.map((s: { name: string }) => s.name);

describe("/api/workflow-shapes", () => {
  it("creates a shape and reads it back by ref and version", async () => {
    const made = await create();

    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({
      ref: "review-loop",
      shape: { name: "review-loop", version: 1, scope: "global" },
      graph: { start: "a" },
    });
    expect(await send("GET", "/review-loop?version=1")).toEqual({
      status: 200,
      body: made.body,
    });
  });

  it("changes a shape, and answers 409 to a stale version", async () => {
    await create();
    const put = () =>
      send("PUT", "/review-loop", {
        version: 1,
        shape: content({ title: "Better" }),
      });

    expect(await put()).toMatchObject({
      status: 200,
      body: { shape: { version: 2, title: "Better" } },
    });
    expect(await put()).toMatchObject({
      status: 409,
      body: {
        error: expect.any(String),
        problems: [{ at: "version", problem: expect.any(String) }],
      },
    });
  });

  it("archives and restores, and lists by status", async () => {
    await create();
    await create({ name: "other" });

    expect(await send("POST", "/other/archive")).toMatchObject({
      status: 200,
      body: { shape: { name: "other", status: "archived" } },
    });
    expect(await names()).toEqual(["review-loop"]);
    expect(await names("?status=archived")).toEqual(["other"]);
    expect(await names("?status=active,archived")).toEqual([
      "other",
      "review-loop",
    ]);
    expect(await names("?status=all")).toEqual(["other", "review-loop"]);
    expect(await send("POST", "/other/restore")).toMatchObject({
      status: 200,
      body: { shape: { status: "active" } },
    });
  });

  it("answers 400 with the problems of a refusal", async () => {
    const refused = await create({ start: "nowhere" });

    expect(refused.status).toBe(400);
    expect(refused.body.error).toEqual(expect.any(String));
    expect(refused.body.problems.length).toBeGreaterThan(0);
  });

  it("answers 404 to an unknown ref", async () => {
    const unknown = await send("GET", "/nowhere");

    expect(unknown.status).toBe(404);
    expect(unknown.body.error).toContain("nowhere");
  });

  it("switches defaults and lists them", async () => {
    files.write("review-loop");
    files.write("outer-flow", outerOn("done"), { system: true });

    const switched = await send("POST", "/defaults", {
      on: false,
      name: "review-loop",
    });

    expect(switched).toMatchObject({
      status: 200,
      body: {
        name: "review-loop",
        on: false,
        kept: [],
        system: [],
        sync: { problems: [] },
      },
    });
    expect((await send("GET", "/defaults")).body).toMatchObject({
      defaults: [
        { name: "outer-flow", status: "active" },
        {
          name: "review-loop",
          status: "active",
          switchedOn: false,
          neededBy: ["outer-flow"],
        },
      ],
    });
  });

  it("refuses a request without the token", async () => {
    expect((await send("GET", "")).status).toBe(200);
    expect((await send("GET", "", undefined, null)).status).toBe(401);
  });
});
