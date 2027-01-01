import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsAgentFolderReader as Agent } from "../../../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { EventBus } from "../../../../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../../../../src/adapters/out/system/ids.ts";
import { OpenTurnRegistry } from "../../../../src/core/engine/open-turn.registry.ts";
import { systemClock } from "../../../clock.ts";
import { Harness } from "../../../harness.ts";
import { prolog, rulesWithFirst } from "../../../prolog.ts";
import { createApp } from "../../../support/app.ts";
import { enqueue } from "../../../support/messages.ts";

const RULES = rulesWithFirst(
  "decide_rule(_, tool(_, bash(_, 'git status')), ask, 'test_ask/0') :- !.",
);
const PORT = 7777;

let h: Harness;
let app: Hono;
let token: string;

beforeEach(() => {
  h = new Harness();
  const dir = join(h.root, "agents", "coder");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "agent.md"),
    "---\nroute: claude-code\nworkspace: repo\nbash: [ls, git status]\n---\nCode.\n",
  );
  const turns = new OpenTurnRegistry(systemIds);
  app = createApp({
    ids: systemIds,
    clock: systemClock,
    store: h.store,
    agentsDir: join(h.root, "agents"),
    token: "page",
    port: PORT,
    events: new EventBus(),
    turns,
    ...prolog(join(h.root, "agents"), {
      rulesDir: RULES,
      granted: (a, k) => h.store.approvals.grantFor(a, k) !== null,
    }),
  });
  const message = enqueue(h.store, {
    thread: "t9",
    from: "planner",
    to: "coder",
    kind: "tell",
    body: "check",
    hops: 2,
  });
  token = turns.open({
    agent: new Agent({ dir }),
    message,
    workdir: join(h.root, "wt"),
  }).token;
});
afterEach(() => h.cleanup());

const post = (body: string, headers = { authorization: `Bearer ${token}` }) =>
  app.request(`http://127.0.0.1:${PORT}/gate`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
const bashBody = (command: string) =>
  JSON.stringify({ tool_name: "Bash", tool_input: { command } });
const bash = async (command: string) => (await post(bashBody(command))).json();
const reply = (permissionDecision: string, reason: string) => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision,
    permissionDecisionReason: reason,
  },
});
const waiting = () =>
  reply(
    "deny",
    `needs approval (request ${h.store.approvals.pending()[0]?.id}); end your turn, you will get a message when it is decided`,
  );

describe("POST /gate hook replies", () => {
  it("allow", async () => {
    expect(await bash("ls")).toEqual(reply("allow", "allowed by bash_allowed"));
  });

  it("deny", async () => {
    expect(await bash("rm -rf /")).toEqual(
      reply("deny", "denied by bash_allowed"),
    );
  });

  it("ask", async () => {
    const res = await bash("git status");
    expect(h.store.approvals.pending()).toHaveLength(1);
    expect(res).toEqual(waiting());
  });

  it("allow by a used grant", async () => {
    await bash("git status");
    const id = h.store.approvals.pending()[0]?.id;
    const approved = await app.request(
      `http://127.0.0.1:${PORT}/api/approvals/${id}`,
      {
        method: "POST",
        headers: {
          authorization: "Bearer page",
          "content-type": "application/json",
        },
        body: JSON.stringify({ approve: true }),
      },
    );
    expect(approved.status).toBe(200);
    expect(await bash("git status")).toEqual(
      reply("allow", "allowed by approved"),
    );
  });

  it.each([
    ["a body that is not JSON", "nope"],
    ["a JSON array", "[]"],
    ["a tool_name that is not a string", '{"tool_name":1,"tool_input":{}}'],
    ["a tool_input that is an array", '{"tool_name":"Bash","tool_input":[]}'],
  ])("400 for %s", async (_name, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "expected a PreToolUse body with tool_name and tool_input",
    });
  });

  it("401 with no token", async () => {
    const res = await app.request(`http://127.0.0.1:${PORT}/gate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: bashBody("ls"),
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "missing or bad turn token" });
  });
});
