import { describe, expect, it } from "vitest";
import type { AgentRepository } from "../../../src/core/agent/ports/out/agent.repository.ts";
import type { AgentFolderReader } from "../../../src/core/agent/ports/out/agent-folder.reader.ts";
import { FindAgentListingQuery } from "../../../src/core/agent/queries/find-agent-listing/find-agent-listing.query.ts";
import { FindAgentListingUseCase } from "../../../src/core/agent/queries/find-agent-listing/find-agent-listing.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";

describe("FindAgentListingUseCase", () => {
  const spec = anAgentSpec({ id: "a" });
  const agents = new InMemoryAgentRepository([
    { id: "a", spec },
    { id: "broken", spec: null },
    { id: "b", spec: anAgentSpec({ id: "b" }) },
  ]);
  const find = (
    id: string,
    repository: Pick<AgentRepository, "folders"> = agents,
  ) =>
    new FindAgentListingUseCase(repository).execute(
      new FindAgentListingQuery(id),
    );

  it("returns the listing of a known agent", () => {
    expect(find("a")).toMatchObject({ id: "a", dir: "/agents/a", spec });
  });

  it("returns the error of a broken agent", () => {
    expect(find("broken")?.error).toBeInstanceOf(AgentConfigError);
  });

  it("returns null for an unknown agent", () => {
    expect(find("no")).toBeNull();
  });

  it("loads only the asked agent", () => {
    const loaded: string[] = [];
    const counted = (folder: AgentFolderReader): AgentFolderReader => ({
      id: folder.id,
      dir: folder.dir,
      memoryRoot: folder.memoryRoot,
      load: () => {
        loaded.push(folder.id);
        return folder.load();
      },
      loadWithCode: () => folder.loadWithCode(),
    });
    find("a", { folders: () => agents.folders().map(counted) });
    expect(loaded).toEqual(["a"]);
  });
});
