import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FsAgentRepository } from "../../../src/adapters/out/definitions/fs-agent.repository.ts";
import { FsAgentFolderReader } from "../../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import type { AgentRepository } from "../../../src/core/agent/ports/out/agent.repository.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import {
  pluginRepo,
  tempDir,
  write,
  writeAgent,
} from "../fakes/definition-folders.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";

/**
 * Core has `alpha`, `zeta` and a `broken` agent.md; plugin `audio` has `mixer`.
 */
type World = {
  repo: AgentRepository;
  /** A folder inside the plugin's repo. */
  inPlugin: string;
  elsewhere: string;
  describeAlpha(text: string): void;
};

function fsWorld(): World {
  const root = tempDir("agents-core");
  const agentsDir = join(root, "agents");
  writeAgent(agentsDir, "zeta");
  writeAgent(agentsDir, "alpha");
  write(join(agentsDir, "broken", "agent.md"), "---\nrunner: nope\n---\n");
  const plugin = pluginRepo("audio", root);
  writeAgent(join(plugin.definitionsDir, "agents"), "mixer");
  const inPlugin = join(plugin.repoDir, "src");
  mkdirSync(inPlugin);
  return {
    repo: new FsAgentRepository(agentsDir, [plugin]),
    inPlugin,
    elsewhere: tempDir("agents-other"),
    describeAlpha: (text) => writeAgent(agentsDir, "alpha", text),
  };
}

function memoryWorld(): World {
  const alpha = anAgentSpec({ id: "alpha", description: "The alpha." });
  const repo = new InMemoryAgentRepository([
    { id: "alpha", spec: alpha },
    { id: "broken", spec: null },
    { id: "zeta", spec: anAgentSpec({ id: "zeta" }) },
    {
      id: "audio.mixer",
      pluginId: "audio",
      spec: anAgentSpec({
        id: "audio.mixer",
        plugin: "audio",
        repoDir: "/repo/audio",
      }),
    },
  ]);
  return {
    repo,
    inPlugin: "/repo/audio/src",
    elsewhere: "/repo/other",
    describeAlpha: (description) =>
      repo.put({ id: "alpha", spec: { ...alpha, description } }),
  };
}

const idsOf = (list: { id: string }[]) => list.map((a) => a.id);

describe("FsAgentRepository and an agent that does not load", () => {
  afterEach(() => vi.restoreAllMocks());

  /** `alpha` has a SOUL.md that is a folder; `zeta` is sound. */
  function repoWithUnreadableAlpha(): FsAgentRepository {
    const agentsDir = join(tempDir("agents-unreadable"), "agents");
    writeAgent(agentsDir, "alpha");
    writeAgent(agentsDir, "zeta");
    mkdirSync(join(agentsDir, "alpha", "SOUL.md"));
    return new FsAgentRepository(agentsDir);
  }

  const bug = () =>
    vi.spyOn(FsAgentFolderReader.prototype, "load").mockImplementation(() => {
      throw new TypeError("a bug");
    });

  it("finds null for an agent with an unreadable file", () => {
    expect(repoWithUnreadableAlpha().find("alpha")).toBeNull();
  });

  it("hides only the agent with an unreadable file from all()", () => {
    expect(idsOf(repoWithUnreadableAlpha().all())).toEqual(["zeta"]);
  });

  it("lets any other error through find", () => {
    const repo = repoWithUnreadableAlpha();
    bug();
    expect(() => repo.find("zeta")).toThrow(TypeError);
  });

  it("lets any other error through all", () => {
    const repo = repoWithUnreadableAlpha();
    bug();
    expect(() => repo.all()).toThrow(TypeError);
  });
});

describe.each([
  ["fs", fsWorld],
  ["in-memory", memoryWorld],
])("AgentRepository (%s)", (_name, world) => {
  it("has and finds a core agent and a plugin's agent by id", () => {
    const { repo } = world();
    expect(repo.has("alpha")).toBe(true);
    expect(repo.find("alpha")?.id).toBe("alpha");
    expect(repo.has("audio.mixer")).toBe(true);
    expect(repo.find("audio.mixer")).toMatchObject({
      id: "audio.mixer",
      plugin: "audio",
    });
  });

  it("neither has nor finds an unknown id", () => {
    const { repo } = world();
    for (const id of ["nope", "audio.nope", "nope.mixer", "../agents/alpha"]) {
      expect(repo.has(id)).toBe(false);
      expect(repo.find(id)).toBeNull();
    }
  });

  it("has a broken agent but finds no spec for it", () => {
    const { repo } = world();
    expect(repo.has("broken")).toBe(true);
    expect(repo.find("broken")).toBeNull();
  });

  it("lists every spec that loads and leaves the broken one out", () => {
    const ids = idsOf(world().repo.all());
    expect(ids.toSorted()).toEqual(["alpha", "audio.mixer", "zeta"]);
    expect(ids.filter((id) => !id.includes("."))).toEqual(["alpha", "zeta"]);
  });

  it("gives every folder, broken included, core's before the plugin's", () => {
    expect(idsOf(world().repo.folders())).toEqual([
      "alpha",
      "broken",
      "zeta",
      "audio.mixer",
    ]);
  });

  it("gives readers with a pluginId for plugin agents only", () => {
    expect(
      world()
        .repo.folders()
        .map((f) => f.pluginId),
    ).toEqual([undefined, undefined, undefined, "audio"]);
  });

  it("throws from the load() of a broken folder", () => {
    const broken = world()
      .repo.folders()
      .find((f) => f.id === "broken");
    expect(() => broken?.load()).toThrow(AgentConfigError);
  });

  it("lists a plugin's agents for a workspace inside its repo", () => {
    const { repo, inPlugin } = world();
    expect(idsOf(repo.all(inPlugin)).toSorted()).toEqual([
      "alpha",
      "audio.mixer",
      "zeta",
    ]);
  });

  it("leaves out a plugin's agents for a workspace outside its repo", () => {
    const { repo, elsewhere } = world();
    expect(idsOf(repo.all(elsewhere))).toEqual(["alpha", "zeta"]);
  });

  it("sees an edit on the next call", () => {
    const { repo, describeAlpha } = world();
    expect(repo.find("alpha")?.description).toBe("The alpha.");
    describeAlpha("Edited.");
    expect(repo.find("alpha")?.description).toBe("Edited.");
    expect(repo.all().find((a) => a.id === "alpha")?.description).toBe(
      "Edited.",
    );
  });
});

describe("FsAgentRepository", () => {
  it("gives its folder readers the memory root it was built with", () => {
    const root = tempDir("agents-mem");
    const memoryRoot = tempDir("agents-notes");
    const agentsDir = join(root, "agents");
    writeAgent(agentsDir, "alpha");
    const plugin = pluginRepo("audio", root);
    writeAgent(join(plugin.definitionsDir, "agents"), "mixer");
    const repo: AgentRepository = new FsAgentRepository(
      agentsDir,
      [plugin],
      memoryRoot,
    );
    expect(repo.folders().map((f) => f.memoryRoot)).toEqual([
      memoryRoot,
      memoryRoot,
    ]);
  });
});
