// The routes of workflow runs, end to end on a real SQLite file.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { systemClock } from "../clock.ts";
import { loopedRun } from "../core/workflows/support/status-run.ts";
import { prolog } from "../prolog.ts";
import { createApp } from "../support/app.ts";

async function world() {
  const w = await loopedRun();
  const agentsDir = join(w.root, "agents");
  const app = createApp({
    ids: systemIds,
    clock: systemClock,
    store: w.store,
    agentsDir,
    token: "page-token",
    port: 7777,
    ...prolog(agentsDir),
    // With a run engine, which the test app leaves out.
    features: w.features,
  });
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(
      `http://127.0.0.1:7777/api/workflow-runs${path}`,
      {
        method,
        headers: {
          "content-type": "application/json",
          authorization: "Bearer page-token",
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      },
    );
    return { status: res.status, body: (await res.json()) as any };
  };
  const held = () =>
    w.store.workflowRuns.attempts(w.run).findLast((a) => a.state === "held");
  return { ...w, send, held };
}

describe("GET /api/workflow-runs", () => {
  it("lists the runs and gives one whole", async () => {
    const w = await world();
    const list = await w.send("GET", "");
    expect(list.status).toBe(200);
    expect(list.body.runs.map((r: { id: string }) => r.id)).toEqual([w.run]);
    expect((await w.send("GET", "?task=t_none")).body.runs).toEqual([]);

    const one = await w.send("GET", `/${w.run}`);
    expect(one.status).toBe(200);
    expect(one.body.revisions[0].graph.start).toBe("fix");
    expect(one.body.revisions[0].json).toBeUndefined();
  });

  it("checks its input and knows no unknown run", async () => {
    const w = await world();
    expect((await w.send("GET", "?limit=0")).status).toBe(400);
    expect((await w.send("GET", "?limit=x")).status).toBe(400);
    expect((await w.send("GET", "/nope")).status).toBe(404);
    expect((await w.send("POST", "/nope/cancel")).status).toBe(404);
  });
});

describe("POST /api/workflow-runs/:id", () => {
  it("decides on a held step as the human", async () => {
    const w = await world();
    const decide = (body: unknown) => w.send("POST", `/${w.run}/decide`, body);
    expect((await decide({ node: "each" })).status).toBe(400);
    expect((await decide({ node: "each", decision: "take" })).status).toBe(400);
    expect((await decide({ node: "fix", decision: "again" })).status).toBe(400);

    // The gate had asked about this step: the human's word is the approval.
    const held = w.held();
    if (!held) throw new Error("no held attempt");
    w.store.workflowRuns.changeAttempt({ ...held, askedRule: "ask_me/1" });
    const done = await decide({ node: "each", item: 2, decision: "again" });
    expect(done.status).toBe(200);
    expect(w.held()).toBeUndefined();
  });

  it("revises a run as the human", async () => {
    const w = await world();
    const revise = (body?: unknown) => w.send("POST", `/${w.run}/revise`, body);
    expect((await revise()).status).toBe(400);
    expect((await revise({ reason: "nothing to change" })).status).toBe(400);
    const empty = { start: "x", nodes: [], edges: [] };
    const refused = await revise({ graph: empty });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain("x");
    expect((await w.send("POST", "/nope/revise", {})).status).toBe(400);
    const unknown = await w.send("POST", "/nope/revise", { budget_usd: 1 });
    expect(unknown.status).toBe(404);

    const done = await revise({ budget_usd: 50, reason: "more" });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.budgetUsd).toBe(50);
    expect(done.body.revisions.at(-1).why).toBe("more");
    expect(done.body.revisions.at(-1).by).toBe("human");
  });

  it("cancels a run once", async () => {
    const w = await world();
    const done = await w.send("POST", `/${w.run}/cancel`, { reason: "enough" });
    expect(done.status).toBe(200);
    expect(done.body.canceled).toBe(true);
    expect(done.body.run.status).toBe("canceled");
    const again = await w.send("POST", `/${w.run}/cancel`);
    expect(again.body.canceled).toBe(false);
  });
});
