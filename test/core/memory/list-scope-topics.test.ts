import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FsTopicRepository } from "../../../src/features/memory/adapters/out/fs/fs-topic.repository.ts";
import { ListScopeTopicsQuery } from "../../../src/features/memory/queries/list-scope-topics/list-scope-topics.query.ts";
import { ListScopeTopicsUseCase } from "../../../src/features/memory/queries/list-scope-topics/list-scope-topics.use-case.ts";
import { FakeTopics, PROJECT, ROLE, topic } from "./fakes.ts";

const setup = () => {
  const topics = new FakeTopics();
  topics.put(ROLE, topic("ci", ["run lint"]));
  topics.put(PROJECT, topic("db", ["use sqlite"]));
  return { topics, useCase: new ListScopeTopicsUseCase(topics) };
};

describe("ListScopeTopicsUseCase", () => {
  it.each([
    ["role", ROLE, topic("ci", ["run lint"])],
    ["project", PROJECT, topic("db", ["use sqlite"])],
  ] as const)(
    "returns the %s folder of the agent and its topics",
    (scope, folder, stored) => {
      const result = setup().useCase.execute(
        new ListScopeTopicsQuery("a1", "/mem", "/repo", scope),
      );
      expect(result).toEqual({ folder, topics: [stored] });
    },
  );

  it("has no folder and no topics for the project scope without a repo", () => {
    const result = setup().useCase.execute(
      new ListScopeTopicsQuery("a1", "/mem", null, "project"),
    );
    expect(result).toEqual({ folder: null, topics: [] });
  });

  it("never asks for the folder to be created", () => {
    const { topics, useCase } = setup();
    const scopeDir = vi.spyOn(topics, "scopeDir");
    useCase.execute(new ListScopeTopicsQuery("a1", "/mem", "/repo", "project"));
    expect(scopeDir).toHaveBeenCalled();
    expect(scopeDir.mock.calls.map((call) => call[3])).not.toContain(true);
  });

  it("leaves a memory root that does not exist uncreated", () => {
    const tmp = mkdtempSync(join(tmpdir(), "scope-topics-"));
    try {
      const memoryRoot = join(tmp, "memory");
      const useCase = new ListScopeTopicsUseCase(new FsTopicRepository());
      const result = useCase.execute(
        new ListScopeTopicsQuery("a1", memoryRoot, "/repo", "project"),
      );
      expect(result.topics).toEqual([]);
      expect(existsSync(memoryRoot)).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
