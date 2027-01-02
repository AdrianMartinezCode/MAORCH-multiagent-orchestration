import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FindMemoryProjectQuery } from "../../../src/features/memory/queries/find-memory-project/find-memory-project.query.ts";
import { FindMemoryProjectUseCase } from "../../../src/features/memory/queries/find-memory-project/find-memory-project.use-case.ts";

const find = (repo: string | null) => {
  const projectKey = vi.fn(() => "app-key");
  const projectRepo = vi.fn(() => repo as string);
  const useCase = new FindMemoryProjectUseCase(
    { projectKey },
    { projectRepo, isRepo: () => true },
  );
  const found = useCase.execute(
    new FindMemoryProjectQuery("builder", "/work/tree", "data/memory"),
  );
  return { found, projectKey, projectRepo };
};

describe("FindMemoryProjectUseCase", () => {
  it("answers the workspace's repo and the key memory keeps its notes under", () => {
    const { found, projectKey, projectRepo } = find("/repos/app");
    expect(found).toEqual({ repo: "/repos/app", key: "app-key" });
    expect(projectRepo).toHaveBeenCalledWith("/work/tree");
    expect(projectKey.mock.calls[0]).toEqual([
      join(resolve("data/memory"), "builder"),
      "/repos/app",
    ]);
  });

  it("answers null for no repo and for a repo that keeps no project", () => {
    // The repo that has a project shows the null is not the only answer.
    expect(find("/repos/app").found).not.toBeNull();
    expect(find(null).found).toBeNull();
    expect(find("/data/evals/workspaces/t1").found).toBeNull();
  });
});
