import { expect, it } from "vitest";
import type { WorktreeFolder } from "../../../src/core/worktree/domain/model/worktree-instance.ts";
import type { WorktreeReader } from "../../../src/core/worktree/ports/out/worktree.reader.ts";
import { ListWorktreesQuery } from "../../../src/core/worktree/queries/list-worktrees/list-worktrees.query.ts";
import { ListWorktreesUseCase } from "../../../src/core/worktree/queries/list-worktrees/list-worktrees.use-case.ts";

const folder = (agent: string): WorktreeFolder => ({
  agent,
  thread: "t1",
  path: `/w/${agent}@t1`,
  branch: `agent/${agent}@t1`,
  folder: `${agent}@t1`,
});

class FakeWorktrees implements WorktreeReader {
  instances() {
    return [folder("coder"), folder("writer")];
  }
  state() {
    return { head: "abc", dirty: true };
  }
  ahead(): number | null {
    throw new Error("no workspace to count in");
  }
}

const none = { execute: () => [] };
const listWorktrees = new ListWorktreesUseCase(
  new FakeWorktrees(),
  none,
  { execute: () => null },
  none,
  { execute: () => false },
);

it("lists every instance, with no workspace for an agent that does not load", () => {
  expect(listWorktrees.execute(new ListWorktreesQuery())).toMatchObject([
    { agent: "coder", workspace: null, ahead: null, dirty: true },
    { agent: "writer", workspace: null, ahead: null, dirty: true },
  ]);
});

it("lists only the instances of the agent asked for", () => {
  expect(listWorktrees.execute(new ListWorktreesQuery("writer"))).toEqual([
    {
      ...folder("writer"),
      ahead: null,
      dirty: true,
      pending: 0,
      running: false,
      workspace: null,
      kept: false,
    },
  ]);
});
