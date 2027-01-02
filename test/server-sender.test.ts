import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { loadAgents } from "../src/adapters/out/definitions/agents.ts";

const root = mkdtempSync(join(tmpdir(), "server-sender-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

it("refuses an agent folder named like the server sender", () => {
  mkdirSync(join(root, "server"));
  writeFileSync(
    join(root, "server", "agent.md"),
    "---\nmodel: fake\ndescription: x\n---\nHello.\n",
  );
  expect(() => loadAgents(root)[0]?.load()).toThrow("names the server");
});
