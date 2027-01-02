// `pnpm cli shapes` on runs: the human's record of what was executed.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { main } from "../../src/main/cli-main.ts";
import { loopedRun } from "../core/workflows/support/status-run.ts";

async function world() {
  const w = await loopedRun();
  const cli = async (...args: string[]) => {
    const out: string[] = [];
    const io = {
      out: (l: string) => out.push(l),
      err: (l: string) => out.push(l),
    };
    const db = join(w.root, "agents.db");
    const agents = join(w.root, "agents");
    const code = await main(
      ["--db", db, "--agents", agents, "shapes", ...args],
      io,
    );
    return { code, text: out.join("\n") };
  };
  const held = () =>
    w.store.workflowRuns.attempts(w.run).findLast((a) => a.state === "held");
  return { ...w, cli, held };
}

describe("shapes runs and run", () => {
  it("lists the runs and marks the open ones", async () => {
    const w = await world();
    const { code, text } = await w.cli("runs");
    expect(code, text).toBe(0);
    expect(text).toMatch(new RegExp(`\\* +${w.run} +review-loop +open`));
    expect((await w.cli("runs", "--task", "t_none")).text).toBe("no runs");
    const json = JSON.parse((await w.cli("runs", "--all", "--json")).text);
    expect(json.runs.map((r: { id: string }) => r.id)).toEqual([w.run]);
  });

  it("shows the whole record, nothing cut, with control characters inert", async () => {
    const w = await world();
    const last = w.held();
    if (!last) throw new Error("no held attempt");
    const reason = `\u001b[31m${"y".repeat(700)}\u202e`;
    w.store.workflowRuns.changeAttempt({ ...last, reason });

    const { code, text } = await w.cli("run", w.run);

    expect(code, text).toBe(0);
    expect(text).toContain(`\\x1b[31m${"y".repeat(700)}\\u202e`);
    expect(text).not.toContain("\u001b");
    expect(text).toContain("OUTPUT-VALUE");
    expect(text).toContain("revision 0");
    expect(text).toContain("graph, starting at fix:");
    expect(text).toContain("Do each");
    expect(text).toMatch(/step each item 2, execution 1, try 1: held/);
    const json = JSON.parse((await w.cli("run", w.run, "--json")).text);
    expect(json.id).toBe(w.run);
    expect(json.attempts.length).toBeGreaterThan(5);
    expect(json.revisions[0].graph.start).toBe("fix");
  });

  it("refuses an unknown run", async () => {
    const w = await world();
    const { code, text } = await w.cli("run", "nope");
    expect(code).toBe(1);
    expect(text).toContain("nope");
  });
});

describe("shapes revise", () => {
  it("lets the human change the budget and the graph", async () => {
    const w = await world();
    const none = await w.cli("revise", w.run);
    expect(none.code, none.text).toBe(2);
    expect((await w.cli("revise", w.run, "--budget", "x")).code).toBe(2);

    const done = await w.cli("revise", w.run, "--budget", "50");
    expect(done.code, done.text).toBe(0);
    expect(w.store.workflowRuns.get(w.run)?.budgetUsd).toBe(50);

    const record = JSON.parse((await w.cli("run", w.run, "--json")).text);
    const { graph } = record.revisions.at(-1);
    const file = join(w.root, "graph.json");
    const limits = { ...graph.limits, hours: 5 };
    writeFileSync(file, JSON.stringify({ ...graph, limits }));
    const revised = await w.cli(
      "revise",
      w.run,
      "--file",
      file,
      "--reason",
      "more time",
    );
    expect(revised.code, revised.text).toBe(0);
    const state = w.store.workflowRuns.get(w.run)?.state;
    expect(state?.graph.limits?.hours).toBe(5);

    writeFileSync(file, JSON.stringify({ ...graph, start: "nowhere" }));
    const refused = await w.cli("revise", w.run, "--file", file);
    expect(refused.code).toBe(2);
    expect(refused.text).toContain("nowhere");
  });
});

describe("shapes decide and cancel-run", () => {
  it("lets the human decide on a held step", async () => {
    const w = await world();
    const refused = await w.cli("decide", w.run, "each", "take");
    expect(refused.code).toBe(2);
    // The gate had asked about this step: the human's word is the approval.
    const held = w.held();
    if (!held) throw new Error("no held attempt");
    w.store.workflowRuns.changeAttempt({ ...held, askedRule: "ask_me/1" });
    const done = await w.cli("decide", w.run, "each", "again", "--item", "2");
    expect(done.code, done.text).toBe(0);
    expect(w.held()).toBeUndefined();
  });

  it("cancels a run once", async () => {
    const w = await world();
    const done = await w.cli("cancel-run", w.run, "--reason", "enough");
    expect(done.code, done.text).toBe(0);
    expect(w.store.workflowRuns.get(w.run)?.status).toBe("canceled");
    const again = await w.cli("cancel-run", w.run);
    expect(again.text).toContain("over already");
  });
});
