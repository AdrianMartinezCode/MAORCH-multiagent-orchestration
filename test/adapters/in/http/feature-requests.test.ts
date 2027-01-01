// The exact replies of the routes that read a request by hand, pinned through
// HTTP, so a refactor of the parsing cannot change them.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { systemIds } from "../../../../src/adapters/out/system/ids.ts";
import { systemClock } from "../../../clock.ts";
import { Harness } from "../../../harness.ts";
import { prolog } from "../../../prolog.ts";
import { createApp } from "../../../support/app.ts";
import { addExternal } from "../../../support/externals.ts";
import { enqueue } from "../../../support/messages.ts";

const TOKEN = "page-token";
const BASE = "http://127.0.0.1:7777";

let h: Harness;

beforeEach(() => {
  h = new Harness();
  h.setup({ planner: [] });
});
afterEach(() => h.cleanup());

const registryFile = () => join(h.root, "data", "plugins.json");

function app() {
  const agentsDir = join(h.root, "agents");
  return createApp({
    ids: systemIds,
    clock: systemClock,
    store: h.store,
    agentsDir,
    token: TOKEN,
    port: 7777,
    pluginsFile: registryFile(),
    ...prolog(agentsDir),
  });
}

/** One request; `raw` is the body as sent. */
async function send(
  method: string,
  path: string,
  raw?: string,
  token: string | null = TOKEN,
) {
  const res = await app().request(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token !== null && { authorization: `Bearer ${token}` }),
    },
    ...(raw !== undefined && { body: raw }),
  });
  return { status: res.status, text: await res.text() };
}

const get = (path: string) => send("GET", path);
const reply = (status: number, body: unknown) => ({
  status,
  text: JSON.stringify(body),
});
const refused = (error: string, status = 400) => reply(status, { error });
const NOT_JSON = refused("body must be JSON");

describe("PUT /api/evals/labelling/settings", () => {
  const put = (raw: string) =>
    send("PUT", "/api/evals/labelling/settings", raw);

  it("refuses a body that is not JSON", async () => {
    expect(await put("{ no")).toEqual(NOT_JSON);
  });

  it.each([
    ["enabled", "yes", "true or false"],
    ["enabled", null, "true or false"],
    ["maxRunning", 0, "a whole number above 0"],
    ["maxRunning", 1.5, "a whole number above 0"],
    ["maxRunning", "1", "a whole number above 0"],
    ["dailyUsd", 0, "a number above 0"],
    ["dailyUsd", "5", "a number above 0"],
    ["taskUsd", -1, "a number above 0"],
    ["taskUsd", null, "a number above 0"],
  ])("refuses %s = %j", async (field, value, what) => {
    expect(await put(JSON.stringify({ [field]: value }))).toEqual(
      reply(400, { error: `${field} must be ${what}`, field }),
    );
  });

  it.each([
    [{ maxRunning: 0, enabled: 1 }, "enabled", "true or false"],
    [{ dailyUsd: 0, maxRunning: 0 }, "maxRunning", "a whole number above 0"],
    [{ taskUsd: 0, dailyUsd: 0 }, "dailyUsd", "a number above 0"],
  ])("names the first bad field of %j", async (body, field, what) => {
    expect(await put(JSON.stringify(body))).toEqual(
      reply(400, { error: `${field} must be ${what}`, field }),
    );
  });

  it.each(["{}", "null", "3", '"x"', "[]", '{"other":1}'])(
    "takes %s and changes nothing",
    async (raw) => {
      const set = await put(
        '{"enabled":true,"maxRunning":3,"dailyUsd":7,"taskUsd":2}',
      );
      expect(set).toEqual(
        reply(200, { enabled: true, maxRunning: 3, dailyUsd: 7, taskUsd: 2 }),
      );

      expect(await put(raw)).toEqual(set);
    },
  );
});

describe("POST /api/evals/labels", () => {
  const post = (raw: string) => send("POST", "/api/evals/labels", raw);
  const badVerdict = refused("verdict must be pass or fail");

  it("refuses a body that is not JSON", async () => {
    expect(await post("{ no")).toEqual(NOT_JSON);
  });

  it.each([
    ["null", "task_id"],
    ["3", "task_id"],
    ["[]", "task_id"],
    ["{}", "task_id"],
    ['{"task_id":"","rubric":""}', "task_id"],
    ['{"task_id":7,"rubric":"r"}', "task_id"],
    ['{"task_id":"t"}', "rubric"],
    ['{"task_id":"t","rubric":""}', "rubric"],
    ['{"task_id":"t","rubric":7}', "rubric"],
  ])("refuses %s for its %s", async (raw, field) => {
    expect(await post(raw)).toEqual(refused(`${field} is required`));
  });

  it.each([undefined, 1, true, null, ["pass"]])(
    "takes the verdict %j as an empty one",
    async (verdict) => {
      const body = { task_id: "t", rubric: "r", verdict };

      expect(await post(JSON.stringify(body))).toEqual(badVerdict);
    },
  );
});

describe("POST /api/evals/reports", () => {
  const post = (raw: string) => send("POST", "/api/evals/reports", raw);
  const NEEDS = "report_behaviour needs a non-empty 'target' and 'what'";
  const ok = { target: "planner", what: "it looped", kind: "other" };

  it("refuses a body that is not JSON", async () => {
    expect(await post("{ no")).toEqual(NOT_JSON);
  });

  it.each(["null", "3", '"x"', "[]", "{}"])(
    "refuses %s as having no target",
    async (raw) => {
      expect(await post(raw)).toEqual(refused(NEEDS));
    },
  );

  it.each([
    ["a blank target", { target: " " }, NEEDS],
    ["a blank what", { what: "" }, NEEDS],
    [
      "an unknown kind",
      { kind: "odd" },
      "report_behaviour's 'kind' must be one of bug, bad-decision, suspicious, regression, other",
    ],
    [
      "task_ids that are not a list",
      { task_ids: "t1" },
      "report_behaviour's 'task_ids' must be a list of non-empty task ids",
    ],
    [
      "a blank expected",
      { expected: " " },
      "report_behaviour's 'expected' must be a non-empty string",
    ],
  ])("refuses %s", async (_case, change, message) => {
    expect(await post(JSON.stringify({ ...ok, ...change }))).toEqual(
      refused(message),
    );
  });

  it.each([
    ["an unknown target", { target: "nobody" }, "no agent or team nobody"],
    ["an unknown evidence task", { task_ids: ["t9"] }, "no task t9"],
  ])("refuses %s with 400", async (_case, change, message) => {
    expect(await post(JSON.stringify({ ...ok, ...change }))).toEqual(
      refused(message),
    );
  });

  it("answers an opened report with its report and outcome", async () => {
    const res = await post(JSON.stringify(ok));
    const body = JSON.parse(res.text);

    expect(res.status).toBe(200);
    expect(Object.keys(body)).toEqual(["report", "outcome"]);
    expect(body.outcome).toBe("opened");
    expect(body.report).toMatchObject({
      target: "planner",
      kind: "other",
      what: "it looped",
      reporter: "human",
    });
  });

  it("adds a warning when the investigation does not start", async () => {
    const res = await post(JSON.stringify({ ...ok, kind: "bug" }));
    const body = JSON.parse(res.text);

    expect(res.status).toBe(200);
    expect(Object.keys(body)).toEqual(["report", "outcome", "warning"]);
    expect(body.outcome).toBe("opened");
    expect(body.warning).toMatch(
      /^recorded, but its investigation did not start: ./,
    );
  });
});

describe("GET /api/evals/scorecards", () => {
  const since = (raw: string) =>
    `since must be an ISO date or a number of days like 7d, got '${raw}'`;

  it.each([
    ["target=nobody", 404, "no agent or team 'nobody'"],
    ["since=soon", 400, since("soon")],
    ["since=7", 400, since("7")],
    ["since=2026-99-99", 400, since("2026-99-99")],
    ["bucket=month", 400, "bucket must be week, got 'month'"],
    ["bucket=", 400, "bucket must be week, got ''"],
  ])("refuses ?%s", async (query, status, message) => {
    expect(await get(`/api/evals/scorecards?${query}`)).toEqual(
      refused(message, status),
    );
  });

  it.each(["target=", "since=", "since=7d", "since=2026-01-01", "bucket=week"])(
    "takes ?%s",
    async (query) => {
      expect((await get(`/api/evals/scorecards?${query}`)).status).toBe(200);
    },
  );
});

describe("GET /api/plugins", () => {
  it.each([
    ['{"plugins":1}', '"plugins" must be a list'],
    ['{"plugins":[{}]}', "plugins[0] is not a plugin entry"],
  ])("answers 500 for the registry %s", async (content, problem) => {
    mkdirSync(join(h.root, "data"), { recursive: true });
    writeFileSync(registryFile(), content);

    expect(await get("/api/plugins")).toEqual(
      refused(`${registryFile()}: ${problem}`, 500),
    );
  });
});

describe("GET /api/threads", () => {
  beforeEach(() => {
    for (let i = 0; i < 101; i++) {
      enqueue(h.store, {
        thread: `t${i}`,
        from: "human",
        to: "planner",
        kind: "tell",
        body: "go",
        hops: 0,
      });
    }
  });

  it.each([
    ["", 100],
    ["?limit=1", 1],
    ["?limit=1000", 101],
  ])("lists with '%s' %i threads", async (query, count) => {
    const res = await get(`/api/threads${query}`);

    expect(res.status).toBe(200);
    expect(JSON.parse(res.text)).toHaveLength(count);
  });

  it.each(["0", "-1", "1001", "1.5", "abc", ""])(
    "refuses limit='%s'",
    async (limit) => {
      expect(await get(`/api/threads?limit=${limit}`)).toEqual(
        refused("limit must be an integer from 1 to 1000"),
      );
    },
  );
});

describe("GET /api/threads/:id/subagents", () => {
  const path = "/api/threads/t1/subagents";

  it.each([
    "",
    "?agent=planner",
    "?type=scout",
    "?agent=&type=scout",
    "?agent=planner&type=",
  ])("refuses '%s'", async (query) => {
    expect(await get(path + query)).toEqual(refused("give agent and type"));
  });

  it("lists the runs when both are given", async () => {
    enqueue(h.store, {
      thread: "t1",
      from: "human",
      to: "planner",
      kind: "tell",
      body: "go",
      hops: 0,
    });

    expect(await get(`${path}?agent=planner&type=scout`)).toEqual(
      reply(200, []),
    );
  });
});

describe("GET /external/notices", () => {
  const notices = (query: string, token: string | null) =>
    send("GET", `/external/notices${query}`, undefined, token);
  const outside = () => addExternal(h.store.externals, "term").token;
  const BAD_WAIT = "wait must be a number >= 0";

  it.each([
    ["no token", null, ""],
    ["a wrong token", "nope", ""],
    ["a bad session and wait", null, "?session=%21&wait=-1"],
  ])("answers 401 with %s", async (_case, token, query) => {
    expect(await notices(query, token)).toEqual(
      refused("missing or bad token", 401),
    );
  });

  it.each([
    ["?session=%21", "bad session"],
    ["?wait=-1", BAD_WAIT],
    ["?wait=abc", BAD_WAIT],
    ["?wait=Infinity", BAD_WAIT],
    ["?session=%21&wait=-1", "bad session"],
  ])("refuses '%s'", async (query, message) => {
    expect(await notices(query, outside())).toEqual(refused(message));
  });

  it.each(["", "?session=&wait="])(
    "answers at once with '%s'",
    async (query) => {
      expect(await notices(query, outside())).toEqual(
        reply(200, { subscribed: false, notices: [] }),
      );
    },
  );
});
