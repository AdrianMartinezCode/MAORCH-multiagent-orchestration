import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentDetails } from "../src/adapters/in/http/agent/agent-details.response.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { type Stack, startStack } from "../src/main/stack.ts";
import { RULES_DIR } from "./prolog.ts";

// `serve --worktrees <dir>` must move the agent details' instances too.

let root: string;
let store: SqliteDatabase;
let stack: Stack;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "details-worktrees-"));
  mkdirSync(join(root, "agents", "coder"), { recursive: true });
  writeFileSync(
    join(root, "agents", "coder", "agent.md"),
    "---\nmodel: default\ncan_message: []\n---\nYou are coder.\n",
  );
  // An instance folder (agent@thread) in a directory that is not data/worktrees.
  mkdirSync(join(root, "elsewhere", "coder@t-abc"), { recursive: true });
  store = new SqliteDatabase(join(root, "agents.db"));
  stack = await startStack({
    store,
    agentsDir: join(root, "agents"),
    rulesDir: RULES_DIR,
    port: 0,
    models: {
      get: () => {
        throw new Error("no model calls in this test");
      },
    },
    claude: { worktreesDir: join(root, "elsewhere") },
  });
});

afterEach(async () => {
  await stack.close();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe("agent details and --worktrees", () => {
  it("lists the instances found in the configured worktrees folder", async () => {
    const res = await fetch(`http://127.0.0.1:${stack.port}/api/agents/coder`, {
      headers: { authorization: `Bearer ${stack.token}` },
    });
    const details = (await res.json()) as AgentDetails;
    expect(details.instances.map((i) => i.folder)).toEqual(["coder@t-abc"]);
    expect(details.instancesTotal).toBe(1);
  });
});
