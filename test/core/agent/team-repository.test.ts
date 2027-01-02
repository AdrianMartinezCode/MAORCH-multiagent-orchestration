import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FsTeamRepository } from "../../../src/adapters/out/definitions/fs-team.repository.ts";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import type { TeamRepository } from "../../../src/core/agent/ports/out/team.repository.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import {
  pluginRepo,
  tempDir,
  writeAgent,
  writeTeam,
} from "../fakes/definition-folders.ts";
import { InMemoryTeamRepository } from "../fakes/in-memory-team.repository.ts";

/**
 * Core has the team `dev` and a `broken` one; plugin `audio` has `crew`, led by
 * its `mixer` (core has a `mixer` too).
 */
type World = {
  repo: TeamRepository;
  dir: string;
  describeDev(text: string): void;
};

function fsWorld(): World {
  const root = tempDir("teams-core");
  const agentsDir = join(root, "agents");
  const teamsDir = join(root, "teams");
  writeAgent(agentsDir, "alpha");
  writeAgent(agentsDir, "mixer");
  writeTeam(teamsDir, "dev", "alpha", ["alpha"]);
  writeTeam(teamsDir, "broken", "ghost", ["ghost"]);
  const plugin = pluginRepo("audio", root);
  writeAgent(join(plugin.definitionsDir, "agents"), "mixer");
  writeTeam(join(plugin.definitionsDir, "teams"), "crew", "mixer", ["mixer"]);
  return {
    repo: new FsTeamRepository(agentsDir, [plugin]),
    dir: teamsDir,
    describeDev: (text) => writeTeam(teamsDir, "dev", "alpha", ["alpha"], text),
  };
}

function aTeam(id: string, lead: string): Team {
  return {
    id,
    name: id,
    description: "The dev.",
    lead,
    members: [lead],
    workflowNames: [],
    charter: "Work together.",
    dir: `/r/teams/${id}`,
  };
}

function memoryWorld(): World {
  const dev = aTeam("dev", "alpha");
  const repo = new InMemoryTeamRepository(
    [dev, aTeam("audio.crew", "audio.mixer")],
    [new AgentConfigError("/r/teams/broken/team.md", "lead", "no agent")],
  );
  return {
    repo,
    dir: "/r/teams",
    describeDev: (description) => repo.put({ ...dev, description }),
  };
}

describe.each([
  ["fs", fsWorld],
  ["in-memory", memoryWorld],
])("TeamRepository (%s)", (_name, world) => {
  it("names the teams folder", () => {
    const { repo, dir } = world();
    expect(repo.dir).toBe(dir);
  });

  it("lists the good teams and one error for the broken team.md", () => {
    const { repo, dir } = world();
    const load = repo.all();
    expect(load.teams.map((t) => t.id)).toEqual(["dev", "audio.crew"]);
    expect(load.errors.map((e) => e.file)).toEqual([
      join(dir, "broken", "team.md"),
    ]);
  });

  it("names a plugin's team and its short members with the plugin's prefix", () => {
    const crew = world()
      .repo.all()
      .teams.find((t) => t.id === "audio.crew");
    expect(crew?.lead).toBe("audio.mixer");
    expect(crew?.members).toEqual(["audio.mixer"]);
  });

  it("sees an edit on the next call", () => {
    const { repo, describeDev } = world();
    const description = () =>
      repo.all().teams.find((t) => t.id === "dev")?.description;
    expect(description()).toBe("The dev.");
    describeDev("Edited.");
    expect(description()).toBe("Edited.");
  });
});
