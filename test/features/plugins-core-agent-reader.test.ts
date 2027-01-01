import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsCoreAgentReader } from "../../src/features/plugins/adapters/out/fs/fs-core-agent.reader.ts";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "core-agents-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("FsCoreAgentReader", () => {
  it("gives the folders with an agent.md, sorted", () => {
    for (const id of ["scout", "builder", "empty"]) {
      mkdirSync(join(dir, id));
    }
    writeFileSync(join(dir, "scout", "agent.md"), "x");
    writeFileSync(join(dir, "builder", "agent.md"), "x");
    writeFileSync(join(dir, "README.md"), "x");
    expect(new FsCoreAgentReader(dir).ids()).toEqual(["builder", "scout"]);
  });

  it("gives none when the folder is missing", () => {
    expect(new FsCoreAgentReader(join(dir, "nope")).ids()).toEqual([]);
  });
});
