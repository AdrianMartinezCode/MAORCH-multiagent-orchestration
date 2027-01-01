import { expect, it } from "vitest";
import { GetMemoryOverviewQuery } from "../../../src/features/memory/queries/get-memory-overview/get-memory-overview.query.ts";
import { GetMemoryOverviewUseCase } from "../../../src/features/memory/queries/get-memory-overview/get-memory-overview.use-case.ts";
import { FakePersonalNotes, FakeProjectRepos, listing } from "./fakes.ts";

it("reads every agent's memory and the repos' claude notes", () => {
  const read: string[] = [];
  const personal = Object.assign(new FakePersonalNotes(), {
    projectsDir: "/claude",
  });
  new GetMemoryOverviewUseCase(
    {
      execute: (q) => {
        read.push(q.agent);
        return { dir: "/mem/a1", role: [], projects: [] };
      },
    },
    personal,
    { execute: () => [listing("a1")] },
    { execute: () => [] },
    new FakeProjectRepos(),
  ).execute(new GetMemoryOverviewQuery("/mem"));
  expect(read).toEqual(["a1"]);
  expect(personal.asked).toEqual(["/repo"]);
});

it("never asks git about a task workspace in an eval trial repo", () => {
  const asked: string[] = [];
  new GetMemoryOverviewUseCase(
    { execute: () => ({ dir: "/mem/a1", role: [], projects: [] }) },
    Object.assign(new FakePersonalNotes(), { projectsDir: "/claude" }),
    { execute: () => [listing("a1")] },
    {
      execute: () =>
        [
          { workspace: "/data/evals/workspaces/e_1/case-1" },
          { workspace: "/work/app" },
        ] as never,
    },
    {
      projectRepo: (workspace) => {
        asked.push(workspace);
        return workspace;
      },
      isRepo: () => false,
    },
  ).execute(new GetMemoryOverviewQuery("/mem"));
  expect(asked).toEqual(["/work/app", "/repo"]);
});
