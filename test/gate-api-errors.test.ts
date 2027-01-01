// Every error answer of /api/gate/* and /api/settings/gate-traces (ADR 0153):
// the status and the exact body.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import { prologDeps } from "../src/main/deps.ts";
import { systemClock } from "./clock.ts";
import { engine, RULES_DIR } from "./prolog.ts";
import { AGENTS } from "./rules-golden-cases.ts";
import { createApp } from "./support/app.ts";

const AUTH = { authorization: "Bearer t" };
let root: string;
let store: SqliteDatabase;
let app: Hono;

const make = (withEngine = true) => {
  const { explainedPolicy, ruleReader, ...deps } = prologDeps({
    engine,
    rulesDir: RULES_DIR,
    agentsDir: AGENTS,
  });
  return createApp({
    ids: systemIds,
    clock: systemClock,
    store,
    agentsDir: AGENTS,
    token: "t",
    port: 7777,
    ...deps,
    // Without these two the app has no explainer.
    ...(withEngine && { explainedPolicy, ruleReader }),
  });
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "gate-api-errors-"));
  store = new SqliteDatabase(join(root, "agents.db"));
  app = make();
});
afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

/** Sends `body` as it is, so it can be text that is not JSON. */
const request = (method: string, path: string, body?: string, a = app) =>
  a.request(`http://127.0.0.1:7777${path}`, {
    method,
    headers: { ...AUTH, "content-type": "application/json" },
    ...(body !== undefined && { body }),
  });

const answer = async (res: Response) => {
  const body: unknown = await res.json();
  return { status: res.status, body };
};

const NOT_JSON = "{nope";

describe("GET /api/gate/decisions", () => {
  const decision = "decision must be a comma list of allow, ask, deny";
  const layer =
    "layer must be one of decide_rule, team, agent, taint, grant, error";
  const before = "before must be a decision id";
  const limit = "limit must be a whole number from 1 to 200";

  it.each([
    ["decision=maybe", decision],
    ["decision=allow,maybe", decision],
    ["layer=nope", layer],
    ["before=x", before],
    ["limit=0", limit],
    ["limit=201", limit],
    ["limit=x", limit],
    // Two wrong: decision, then layer, then before, then limit.
    ["limit=0&before=x&layer=nope&decision=maybe", decision],
    ["limit=0&before=x&layer=nope", layer],
    ["limit=0&before=x", before],
  ])("refuses ?%s", async (query, error) => {
    const res = await request("GET", `/api/gate/decisions?${query}`);
    expect(await answer(res)).toEqual({ status: 400, body: { error } });
  });
});

const OBJECT = "expected a JSON object";
const TAINTED = "tainted must be a boolean";
const GRANTED = "granted must be a boolean";

describe("POST /api/gate/explain", () => {
  const NAMES = "agent and action must be strings";
  const FACTS = "facts must be a list of strings";
  const MODS = "agentFacts must be { add?: string[], remove?: string[] }";
  const ok = { agent: "lead", action: "a" };
  const json = (extra: object) => JSON.stringify({ ...ok, ...extra });

  it.each([
    ["a body that is not JSON", NOT_JSON, OBJECT],
    ["an array", "[]", OBJECT],
    ["no agent", JSON.stringify({ action: "a" }), NAMES],
    ["an agent that is not a string", json({ agent: 1 }), NAMES],
    ["no action", JSON.stringify({ agent: "lead" }), NAMES],
    ["an action that is not a string", json({ action: {} }), NAMES],
    ["facts that are not a list", json({ facts: "f" }), FACTS],
    ["a fact that is not a string", json({ facts: [1] }), FACTS],
    ["agentFacts that is not an object", json({ agentFacts: [] }), MODS],
    ["agentFacts that is null", json({ agentFacts: null }), MODS],
    ["an add that is not strings", json({ agentFacts: { add: [1] } }), MODS],
    ["a remove that is not strings", json({ agentFacts: { remove: 1 } }), MODS],
    ["a tainted that is not a boolean", json({ tainted: "yes" }), TAINTED],
    ["a granted that is not a boolean", json({ granted: 1 }), GRANTED],
    [
      "the names first",
      json({ agent: 1, facts: 1, agentFacts: 1, tainted: 1, granted: 1 }),
      NAMES,
    ],
    [
      "then facts",
      json({ facts: 1, agentFacts: 1, tainted: 1, granted: 1 }),
      FACTS,
    ],
    ["then agentFacts", json({ agentFacts: 1, tainted: 1, granted: 1 }), MODS],
    ["then tainted", json({ tainted: 1, granted: 1 }), TAINTED],
  ])("refuses %s", async (_name, body, message) => {
    const res = await request("POST", "/api/gate/explain", body);
    expect(await answer(res)).toEqual({
      status: 400,
      body: { error: "body", message },
    });
  });
});

describe("POST /api/gate/matrix", () => {
  const AGENT_LIST = "agents must be a list of strings";
  const ACTIONS = "actions must be a list of { label, term }";
  const json = (extra: object) => JSON.stringify({ actions: [], ...extra });

  it.each([
    ["a body that is not JSON", NOT_JSON, OBJECT],
    ["an array", "[]", OBJECT],
    ["agents that are not a list", json({ agents: "lead" }), AGENT_LIST],
    ["an agent that is not a string", json({ agents: [1] }), AGENT_LIST],
    ["no actions", "{}", ACTIONS],
    ["actions that are not a list", json({ actions: "a" }), ACTIONS],
    ["an action that is not an object", json({ actions: ["a"] }), ACTIONS],
    ["an action without a term", json({ actions: [{ label: "a" }] }), ACTIONS],
    ["an action without a label", json({ actions: [{ term: "a" }] }), ACTIONS],
    ["a tainted that is not a boolean", json({ tainted: null }), TAINTED],
    ["a granted that is not a boolean", json({ granted: "no" }), GRANTED],
    [
      "agents first",
      json({ agents: 1, actions: 1, tainted: 1, granted: 1 }),
      AGENT_LIST,
    ],
    ["then actions", json({ actions: 1, tainted: 1, granted: 1 }), ACTIONS],
    ["then tainted", json({ tainted: 1, granted: 1 }), TAINTED],
  ])("refuses %s", async (_name, body, message) => {
    const res = await request("POST", "/api/gate/matrix", body);
    expect(await answer(res)).toEqual({
      status: 400,
      body: { error: "body", message },
    });
  });
});

describe("GET /api/gate/rules/affected", () => {
  it.each([
    ["neither rule nor pred", ""],
    ["both rule and pred", "?rule=a&pred=b"],
  ])("refuses %s", async (_name, query) => {
    const res = await request("GET", `/api/gate/rules/affected${query}`);
    expect(await answer(res)).toEqual({
      status: 400,
      body: { error: "give either rule or pred" },
    });
  });
});

describe("PUT /api/settings/gate-traces", () => {
  const PATH = "/api/settings/gate-traces";
  const SHAPE = 'expected exactly { "default": mode, "agents": { id: mode } }';
  const AGENTS_OBJECT = "trace settings 'agents' must be an object";
  const json = (v: unknown) => JSON.stringify(v);

  it.each([
    ["a body that is not JSON", NOT_JSON, SHAPE],
    ["a body that is not an object", "[]", SHAPE],
    ["an extra key", json({ default: "all", agents: {}, x: 1 }), SHAPE],
    ["no default", json({ agents: {} }), SHAPE],
    ["no agents", json({ default: "all" }), SHAPE],
    [
      "a bad default mode",
      json({ default: "some", agents: {} }),
      "unknown trace mode 'some'",
    ],
    [
      "agents that are not an object",
      json({ default: "all", agents: [] }),
      AGENTS_OBJECT,
    ],
    ["null agents", json({ default: "all", agents: null }), AGENTS_OBJECT],
    [
      "a bad agent mode",
      json({ default: "all", agents: { lead: "some" } }),
      "unknown trace mode 'some' for lead",
    ],
    [
      "an unknown agent",
      json({ default: "all", agents: { nobody: "off" } }),
      "unknown agent 'nobody'",
    ],
  ])("refuses %s and keeps the old settings", async (_name, body, message) => {
    const old = { default: "all", agents: { lead: "off" } };
    expect((await request("PUT", PATH, json(old))).status).toBe(200);

    const res = await request("PUT", PATH, body);
    expect(await answer(res)).toEqual({
      status: 400,
      body: { error: "settings", message },
    });
    expect(await answer(await request("GET", PATH))).toEqual({
      status: 200,
      body: { ...old, stats: expect.any(Object) },
    });
  });
});

describe("an unknown decision", () => {
  it.each([
    ["GET", "/api/gate/decisions/abc"],
    ["GET", "/api/gate/decisions/999"],
    ["GET", "/api/gate/decisions/abc/trace"],
    ["GET", "/api/gate/decisions/999/trace"],
    ["POST", "/api/gate/decisions/abc/reevaluate"],
    ["POST", "/api/gate/decisions/999/reevaluate"],
  ])("is not found by %s %s", async (method, path) => {
    const res = await request(method, path);
    expect(await answer(res)).toEqual({
      status: 404,
      body: { error: "not_found" },
    });
  });
});

describe("without the gate engine", () => {
  // Each request would be refused for itself too: the missing engine wins.
  it.each([
    ["POST", "/api/gate/explain", "[]"],
    ["GET", "/api/gate/rules/affected", undefined],
    ["POST", "/api/gate/decisions/999/reevaluate", undefined],
    ["GET", "/api/gate/rules", undefined],
    ["GET", "/api/gate/rules/core", undefined],
    ["POST", "/api/gate/matrix", "[]"],
  ])("answers %s %s as unavailable", async (method, path, body) => {
    const res = await request(method, path, body, make(false));
    expect(await answer(res)).toEqual({
      status: 503,
      body: { error: "unavailable", message: "no gate engine here" },
    });
  });
});
