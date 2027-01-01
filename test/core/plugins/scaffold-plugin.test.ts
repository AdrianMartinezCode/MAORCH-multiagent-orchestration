import { describe, expect, it } from "vitest";
import { ScaffoldPluginQuery } from "../../../src/features/plugins/queries/scaffold-plugin/scaffold-plugin.query.ts";
import { ScaffoldPluginUseCase } from "../../../src/features/plugins/queries/scaffold-plugin/scaffold-plugin.use-case.ts";
import { FakeSource } from "./fakes.ts";

describe("ScaffoldPluginUseCase", () => {
  it("returns the template's files for the repo and which already exist", () => {
    const out = new ScaffoldPluginUseCase(new FakeSource()).execute(
      new ScaffoldPluginQuery("/repo", "audio"),
    );
    expect(out).toEqual({
      repo: "/repo",
      files: [{ path: "/repo/.agentbus/plugin.md", content: "id: audio\n" }],
      existing: ["/repo/.agentbus/plugin.md"],
    });
  });

  it("refuses a repo path that is not absolute", () => {
    const useCase = new ScaffoldPluginUseCase(new FakeSource());
    expect(() =>
      useCase.execute(new ScaffoldPluginQuery("repo", "audio")),
    ).toThrow("repo must be an absolute path, got 'repo'");
  });
});
