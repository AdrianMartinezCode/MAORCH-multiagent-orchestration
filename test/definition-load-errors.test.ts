// A file of a definition that cannot be read or parsed is named with the real
// reason, not taken as missing.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { loadModelsConfig } from "../src/adapters/out/definitions/models.ts";
import { loadSkills } from "../src/adapters/out/definitions/skills.ts";
import { loadSubagents } from "../src/adapters/out/definitions/subagents.ts";
import { agentFactPreds } from "../src/adapters/out/swipl/inventory.ts";
import { ModelsConfigError } from "../src/core/model/domain/model/models-config.ts";
import { AgentConfigError } from "../src/core/shared/agent-config.error.ts";

const tmp = mkdtempSync(join(tmpdir(), "definition-load-errors-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** A folder where the file should be: reading it is EISDIR. */
function folder(path: string): string {
  mkdirSync(path, { recursive: true });
  return path;
}

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  throw new Error("nothing was thrown");
}

describe.each([
  [
    "a skill",
    join("skills", "probe", "SKILL.md"),
    (dir: string) => loadSkills(dir, ["probe"]),
  ],
  [
    "a subagent",
    join("subagents", "probe.md"),
    (dir: string) => loadSubagents(dir, ["probe"]),
  ],
])("the file of %s", (name, file, load) => {
  it("is 'no file' when it is missing", () => {
    const dir = folder(join(tmp, name, "missing"));
    expect(() => load(dir)).toThrow(/no file/);
  });

  it("gives the real reason when it cannot be read", () => {
    const dir = join(tmp, name, "unreadable");
    folder(join(dir, file));
    const error = thrown(() => load(dir));
    expect(error).toBeInstanceOf(AgentConfigError);
    expect(String(error)).toMatch(/EISDIR/);
  });
});

describe("the models catalog", () => {
  it.each([
    ["missing", undefined, /ENOENT/],
    ["not JSON", "{ nope", /JSON/],
  ])("is a ModelsConfigError when it is %s", (name, text, reason) => {
    const file = join(tmp, "models", `${name}.json`);
    folder(dirname(file));
    if (text !== undefined) writeFileSync(file, text);
    const error = thrown(() => loadModelsConfig(file));
    expect(error).toBeInstanceOf(ModelsConfigError);
    expect(String(error)).toMatch(reason);
  });
});

describe("rules/inventory.json", () => {
  it("that cannot be parsed is said, with no facts", () => {
    const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const dir = folder(join(tmp, "rules"));
    writeFileSync(join(dir, "inventory.json"), "{ nope");
    expect(agentFactPreds(dir)).toEqual(new Set());
    expect(String(write.mock.calls[0]?.[0])).toContain("inventory.json");
    write.mockRestore();
  });
});
