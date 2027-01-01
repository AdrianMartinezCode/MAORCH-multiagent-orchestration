// A file of a definition that cannot be read or parsed is named with the real
// reason, not taken as missing.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { FsAgentFolderReader } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { loadModelsConfig } from "../src/adapters/out/definitions/models.ts";
import { loadSkills } from "../src/adapters/out/definitions/skills.ts";
import { loadSubagents } from "../src/adapters/out/definitions/subagents.ts";
import { agentFactPreds } from "../src/adapters/out/swipl/inventory.ts";
import { afterTurn } from "../src/core/engine/after-turn.ts";
import type { Message } from "../src/core/message/domain/model/message.ts";
import { ModelsConfigError } from "../src/core/model/domain/errors/models-config.error.ts";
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

/** An agent folder whose `file` is a folder, so it cannot be read. */
function unreadableAgent(name: string, file: string): FsAgentFolderReader {
  const dir = folder(join(tmp, "agent-folders", name, "agents", "probe"));
  if (file !== "agent.md") {
    writeFileSync(join(dir, "agent.md"), "---\nmodel: default\n---\nP.\n");
  }
  folder(join(dir, file));
  return new FsAgentFolderReader({ dir });
}

describe.each(["agent.md", "SOUL.md"])(
  "an agent with an unreadable %s",
  (f) => {
    it("makes load() throw AgentConfigError", () => {
      const reader = unreadableAgent(`load-${f}`, f);
      expect(thrown(() => reader.load())).toBeInstanceOf(AgentConfigError);
    });

    it("makes loadWithCode() throw AgentConfigError", async () => {
      const reader = unreadableAgent(`code-${f}`, f);
      await expect(reader.loadWithCode()).rejects.toBeInstanceOf(
        AgentConfigError,
      );
    });
  },
);

describe("afterTurn of an agent that cannot be loaded", () => {
  it("returns, and says why on stderr", async () => {
    const reader = unreadableAgent("after-turn", "SOUL.md");
    const why = await reader.loadWithCode().then(
      () => "loaded",
      (err: Error) => err.message,
    );
    const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const message: Message = {
      id: "m1",
      thread: "t1",
      from: "human",
      to: "probe",
      kind: "tell",
      body: "Hi",
      hops: 0,
      createdAt: "2026-01-01T10:00:00.000Z",
    };
    await expect(
      afterTurn(reader, message, { status: "done" }),
    ).resolves.toBeUndefined();
    expect(write).toHaveBeenCalledWith(`afterTurn: agents/probe: ${why}\n`);
    write.mockRestore();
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
