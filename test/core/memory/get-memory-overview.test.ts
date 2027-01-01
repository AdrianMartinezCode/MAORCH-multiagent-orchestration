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
