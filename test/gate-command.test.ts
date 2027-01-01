// `pnpm cli gate explain` and `gate trace` (ADR 0153).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { GateInput } from "../src/core/gate/domain/model/gate-input.ts";
import { auditDetail } from "../src/core/gate/domain/model/gate-result.ts";
import { main } from "../src/main/cli-main.ts";
import { prologDeps } from "../src/main/deps.ts";
import { engine, RULES_DIR } from "./prolog.ts";
import { AGENTS, specs } from "./rules-golden-cases.ts";

const STATUS = "tool('Bash',bash('git status','git status'))";
let root: string;
let db: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "gate-cli-"));
  db = join(root, "agents.db");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function cli(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main([...args, "--db", db, "--agents", AGENTS], {
    out: (l) => out.push(l),
    err: (l) => err.push(l),
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

/** Audits one decision of builder; returns its id. */
async function audited(mode: "all" | "off", tainted: boolean): Promise<number> {
  const store = new SqliteDatabase(db);
  const deps = prologDeps({
    engine,
    rulesDir: RULES_DIR,
    agentsDir: AGENTS,
    traceMode: () => mode,
  });
  const input: GateInput = {
    agent: "builder",
    spec: specs.find((s) => s.id === "builder") as never,
    action: { kind: "tool", tool: "Bash", input: { command: "git status" } },
    workdir: "/home/u/repo",
    thread: { id: "t1", hops: 0, turns: 0, ...(tainted && { tainted }) },
  };
  const result = await deps.gate.decide(input);
  store.audit({
    agent: "builder",
    action: "tool:Bash",
    args: {},
    decision: result.decision,
    rule: result.rule,
    ...auditDetail(result),
  });
  const id = store.decisions.list({ limit: 1 }).rows[0]?.id as number;
  store.close();
  return id;
}

describe("gate explain", () => {
  it("prints the decision, the layers and the matched proof", async () => {
    const { code, out } = await cli("gate", "explain", "builder", STATUS);
    expect(code).toBe(0);
    expect(out).toMatch(/^allow bash_allowed\/2/);
    expect(out).toContain("1 decide_rule/4: allow bash_allowed/2");
    expect(out).toContain("4 taint/6: kept");
    expect(out).toContain("5 grant:");
    expect(out).toContain("rules/features/tools.pl:");
  });

  it("takes --fact, and shows the layer that changed", async () => {
    const { out } = await cli(
      "gate",
      "explain",
      "builder",
      STATUS,
      "--fact",
      "tainted",
    );
    expect(out).toMatch(/^ask tainted_thread\/1/);
    expect(out).toContain("4 taint/6: ask tainted_thread/1 (changed)");
  });

  it("prints the contract JSON with --json", async () => {
    const { out } = await cli("gate", "explain", "builder", STATUS, "--json");
    const parsed = JSON.parse(out);
    expect(parsed).toMatchObject({ decision: "allow", rule: "bash_allowed/2" });
    expect(parsed.trace.steps).toHaveLength(5);
  });

  it("reports a syntax error with its column, and an unknown agent", async () => {
    const bad = await cli(
      "gate",
      "explain",
      "builder",
      "tool('Bash',bash('ls'",
    );
    expect(bad.code).toBe(1);
    expect(bad.err).toMatchInlineSnapshot(
      `"error: syntax at column 22: operator_expected"`,
    );
    const nobody = await cli("gate", "explain", "nobody", STATUS);
    expect(nobody.code).toBe(1);
    expect(nobody.err).toBe("error: no agent 'nobody'");
  });

  it("words a term that is not an action", async () => {
    const bad = await cli("gate", "explain", "builder", "halt");
    expect(bad.code).toBe(1);
    expect(bad.err).toMatchInlineSnapshot(
      `"error: action: 'halt' is not an action term"`,
    );
  });

  it("needs an agent and a term", async () => {
    expect((await cli("gate", "explain", "builder")).code).toBe(2);
    expect((await cli("gate")).code).toBe(2);
  });
});

describe("gate trace", () => {
  it("prints a stored trace", async () => {
    const id = await audited("all", true);
    const { code, out } = await cli("gate", "trace", String(id));
    expect(code).toBe(0);
    expect(out).toMatch(/^ask tainted_thread\/1 {2}\(decision \d+, builder:/);
    expect(out).toContain("4 taint/6: ask tainted_thread/1 (changed)");
    expect(out).toContain("decide(builder,");
  });

  it("prints the stored trace as it is with --json", async () => {
    const id = await audited("all", true);
    const { out } = await cli("gate", "trace", String(id), "--json");
    const store = new SqliteDatabase(db);
    const traceId = store.decisions.find(id)?.traceId ?? null;
    const stored = traceId === null ? null : store.gateTraces.read(traceId);
    store.close();
    expect(stored).not.toBeNull();
    expect(out).toBe(JSON.stringify(JSON.parse(String(stored)), null, 2));
  });

  it("words a missing decision and a trace that was not kept", async () => {
    const id = await audited("off", false);
    expect((await cli("gate", "trace", String(id), "--json")).out).toBe(
      `decision ${id} (allow bash_allowed/2): trace not recorded, ` +
        "or already pruned. 'gate explain' evaluates it against the current rules.",
    );
    expect((await cli("gate", "trace", "999")).err).toBe(
      "error: no decision 999",
    );
  });

  it("says when no trace was recorded, and fails on an unknown id", async () => {
    const id = await audited("off", false);
    const none = await cli("gate", "trace", String(id));
    expect(none.code).toBe(0);
    expect(none.out).toContain("trace not recorded");
    const missing = await cli("gate", "trace", "999");
    expect(missing.code).toBe(1);
    expect(missing.err).toContain("no decision 999");
    expect((await cli("gate", "trace", "x")).code).toBe(2);
  });
});
