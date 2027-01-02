import { describe, expect, it } from "vitest";
import type { ListAgentSpecsPort } from "../../../src/core/agent/ports/in/list-agent-specs.port.ts";
import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import type { ListThreadMessagesPort } from "../../../src/core/message/ports/in/list-thread-messages.port.ts";
import type { FindThreadTaskPort } from "../../../src/core/task/ports/in/find-thread-task.port.ts";
import type { WorktreeFolder } from "../../../src/core/worktree/domain/model/worktree-instance.ts";
import type { CheckKeptAfterTimeoutPort } from "../../../src/core/worktree/ports/in/check-kept-after-timeout.port.ts";
import type { WorktreeReader } from "../../../src/core/worktree/ports/out/worktree.reader.ts";
import { ListWorktreesQuery } from "../../../src/core/worktree/queries/list-worktrees/list-worktrees.query.ts";
import { ListWorktreesUseCase } from "../../../src/core/worktree/queries/list-worktrees/list-worktrees.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { aMessage } from "../fakes/a-message.ts";

const folder = (agent: string, thread = "t1"): WorktreeFolder => ({
  agent,
  thread,
  path: `/w/${agent}@${thread}`,
  branch: `agent/${agent}@${thread}`,
  folder: `${agent}@${thread}`,
});

class FakeWorktrees implements WorktreeReader {
  constructor(
    private readonly folders = [folder("coder"), folder("writer")],
  ) {}
  instances() {
    return this.folders;
  }
  async state(_path: string) {
    return { head: "abc", dirty: true };
  }
  async ahead(
    _workspace: string,
    _head: string,
    _branch: string,
  ): Promise<number | null> {
    throw new Error("no workspace to count in");
  }
}

/** Answers later, and counts the git calls under way. */
class SlowWorktrees extends FakeWorktrees {
  readonly states: string[] = [];
  readonly aheads: string[] = [];
  most = 0;
  private running = 0;

  override async state(path: string) {
    this.states.push(path);
    await this.git();
    return { head: "abc", dirty: false };
  }

  override async ahead(_workspace: string, _head: string, branch: string) {
    this.aheads.push(branch);
    await this.git();
    return 1;
  }

  private async git() {
    this.most = Math.max(this.most, ++this.running);
    await new Promise((resolve) => setImmediate(resolve));
    this.running--;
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

/** The use case over `worktrees`, for an agent `coder` with a workspace. */
function useCaseOver(
  worktrees: WorktreeReader,
  messages: StoredMessage[] = [],
) {
  const taskAsked: string[] = [];
  const keptAsked: string[] = [];
  const specs: ListAgentSpecsPort = {
    execute: () => [anAgentSpec({ id: "coder", workspace: "/repo" })],
  };
  const findThreadTask: FindThreadTaskPort = {
    execute: ({ thread }) => {
      taskAsked.push(thread);
      return null;
    },
  };
  const threadMessages: ListThreadMessagesPort = {
    execute: ({ thread }) => messages.filter((m) => m.thread === thread),
  };
  const checkKept: CheckKeptAfterTimeoutPort = {
    execute: ({ thread }) => {
      keptAsked.push(thread);
      return false;
    },
  };
  const useCase = new ListWorktreesUseCase(
    worktrees,
    specs,
    findThreadTask,
    threadMessages,
    checkKept,
  );
  return {
    list: () => useCase.execute(new ListWorktreesQuery("coder")),
    taskAsked,
    keptAsked,
  };
}

const message = (
  thread: string,
  day: number,
  status: StoredMessage["status"] = "done",
  to = "coder",
) =>
  aMessage({
    id: `m-${thread}-${day}`,
    thread,
    to,
    status,
    createdAt: `2026-01-${String(day).padStart(2, "0")}T00:00:00.000Z`,
  });

/** 25 threads, `t00` the oldest and `t24` the newest. */
const many = Array.from(
  { length: 25 },
  (_, i) => `t${String(i).padStart(2, "0")}`,
);
const manyFolders = many.map((thread) => folder("coder", thread));
const manyMessages = many.map((thread, i) => message(thread, i + 1));

it("lists every instance, with no workspace for an agent that does not load", async () => {
  const { instances } = await listWorktrees.execute(new ListWorktreesQuery());

  expect(instances).toMatchObject([
    { agent: "coder", workspace: null, ahead: null, dirty: true },
    { agent: "writer", workspace: null, ahead: null, dirty: true },
  ]);
});

it("lists only the instances of the agent asked for", async () => {
  const { instances } = await listWorktrees.execute(
    new ListWorktreesQuery("writer"),
  );

  expect(instances).toEqual([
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

describe("the instances chosen", () => {
  it("puts running first, then pending work, then the newest last message, then the folder name", async () => {
    const threads = [
      "silent-b",
      "tie-b",
      "done",
      "queued-old",
      "running-old",
      "silent-a",
      "to-another",
      "tie-a",
      "queued-new",
      "running-new",
    ];
    const { list } = useCaseOver(
      new SlowWorktrees(threads.map((t) => folder("coder", t))),
      [
        message("running-old", 1, "claimed"),
        message("running-new", 2, "claimed"),
        message("queued-old", 3, "queued"),
        message("queued-new", 4, "queued"),
        // Its newest message is to another agent: counts for age, not as work.
        message("to-another", 1),
        message("to-another", 9, "queued", "boss"),
        message("done", 5),
        message("tie-a", 2),
        message("tie-b", 2),
      ],
    );

    const { instances } = await list();

    expect(instances.map((w) => w.thread)).toEqual([
      "running-new",
      "running-old",
      "queued-new",
      "queued-old",
      "to-another",
      "done",
      "tie-a",
      "tie-b",
      "silent-a",
      "silent-b",
    ]);
  });

  it("lists at most 20 instances and counts all of the agent's", async () => {
    const { list } = useCaseOver(
      new SlowWorktrees([...manyFolders, folder("writer", "other")]),
      manyMessages,
    );

    const { instances, total } = await list();

    expect(instances.map((w) => w.thread)).toEqual(
      many.slice(5).toReversed(),
    );
    expect(total).toBe(25);
  });

  it("asks git, the kept check and the thread's task only for the 20 chosen", async () => {
    const worktrees = new SlowWorktrees(manyFolders);
    const { list, taskAsked, keptAsked } = useCaseOver(worktrees, manyMessages);

    await list();

    const chosen = manyFolders.slice(5);
    expect(worktrees.states.toSorted()).toEqual(chosen.map((w) => w.path));
    expect(worktrees.aheads.toSorted()).toEqual(chosen.map((w) => w.branch));
    expect(keptAsked.toSorted()).toEqual(many.slice(5));
    expect(taskAsked.toSorted()).toEqual(many.slice(5));
  });

  it("never has more than 4 git calls under way, over concurrent lists too", async () => {
    const worktrees = new SlowWorktrees(manyFolders);
    const { list } = useCaseOver(worktrees, manyMessages);

    await Promise.all([list(), list()]);

    expect(worktrees.most).toBeLessThanOrEqual(4);
    expect(worktrees.states).toHaveLength(40);
    expect(worktrees.aheads).toHaveLength(40);
  });
});
