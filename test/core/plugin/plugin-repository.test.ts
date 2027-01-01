import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FsPluginRepository } from "../../../src/adapters/out/definitions/fs-plugin.repository.ts";
import type { LoadedPlugin } from "../../../src/core/plugin/domain/model/plugin-manifest.ts";
import type { PluginRepository } from "../../../src/core/plugin/ports/out/plugin.repository.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import {
  pluginRepo,
  tempDir,
  write,
  writePluginManifest,
} from "../fakes/definition-folders.ts";
import { InMemoryPluginRepository } from "../fakes/in-memory-plugin.repository.ts";

/** The plugin `audio` loads; a second root's plugin.md is broken. */
type World = {
  repo: PluginRepository;
  agentsDir: string;
  brokenFile: string;
  renameAudio(name: string): void;
};

function fsWorld(): World {
  const core = tempDir("plugins-core");
  const audio = pluginRepo("audio", core);
  const broken = pluginRepo("broken", core);
  const brokenFile = join(broken.definitionsDir, "plugin.md");
  write(brokenFile, "---\nname: no id\n---\nBroken.\n");
  return {
    repo: new FsPluginRepository([audio, broken]),
    agentsDir: join(audio.definitionsDir, "agents"),
    brokenFile,
    renameAudio: (name) =>
      writePluginManifest(audio.definitionsDir, "audio", name),
  };
}

function memoryWorld(): World {
  const audio: LoadedPlugin = {
    manifest: {
      id: "audio",
      name: "audio",
      version: "0.1.0",
      description: "A plugin.",
      contributes: {},
      rules: [],
      workspaces: ["."],
    },
    root: {
      definitionsDir: "/repo/audio/.agentbus",
      repoDir: "/repo/audio",
      serverRoot: "/r",
    },
    agentsDir: "/repo/audio/.agentbus/agents",
  };
  const brokenFile = "/repo/broken/.agentbus/plugin.md";
  const repo = new InMemoryPluginRepository(
    [audio],
    [new AgentConfigError(brokenFile, "id", "is required")],
  );
  return {
    repo,
    agentsDir: audio.agentsDir,
    brokenFile,
    renameAudio: (name) =>
      repo.put({ ...audio, manifest: { ...audio.manifest, name } }),
  };
}

describe.each([
  ["fs", fsWorld],
  ["in-memory", memoryWorld],
])("PluginRepository (%s)", (_name, world) => {
  it("lists the good plugin and one error for the broken plugin.md", () => {
    const { repo, agentsDir, brokenFile } = world();
    const load = repo.all();
    expect(load.plugins.map((p) => p.manifest.id)).toEqual(["audio"]);
    expect(load.plugins[0]?.agentsDir).toBe(agentsDir);
    expect(load.errors.map((e) => e.file)).toEqual([brokenFile]);
  });

  it("sees an edit on the next call", () => {
    const { repo, renameAudio } = world();
    expect(repo.all().plugins[0]?.manifest.name).toBe("audio");
    renameAudio("Sound");
    expect(repo.all().plugins[0]?.manifest.name).toBe("Sound");
  });
});
