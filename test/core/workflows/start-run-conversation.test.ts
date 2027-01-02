// A start in a thread that is no task opens a task of the same agent for the
// run, for the human and for a schedule only, once for each message.
import { describe, expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskOpening } from "../../../src/core/task/domain/model/task-change.ts";
import {
  ConversationStartRunCommand,
  StartRunCommand,
} from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { AskingMessage } from "../../../src/features/workflows/domain/model/run-opening.ts";
import type { Shape } from "../../../src/features/workflows/domain/model/shape.ts";
import type { NewOwnerTaskGateway } from "../../../src/features/workflows/ports/out/new-owner-task.gateway.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { edge, endStep, step, type World } from "./support/engine-run.ts";

const graph = (node: Record<string, unknown> = { agent: "$owner" }) => ({
  name: "flow",
  title: "Flow",
  description: "A flow.",
  when_to_use: "Always.",
  not_for: "Nothing.",
  start: "a",
  nodes: [step("a", node), endStep("done")],
  edges: [edge("a", "done")],
  limits: { budget_usd: 3 },
});

const message = (extra: Partial<AskingMessage> = {}): AskingMessage => ({
  id: "m1",
  thread: "th1",
  from: "human",
  kind: "tell",
  body: "Run the flow.\nFor last week.",
  ...extra,
});

/** The tasks a conversation opened, over the fake owner tasks. */
function opener(w: () => World) {
  const opened: Task[] = [];
  const firsts: string[] = [];
  const messages = new Map<string, AskingMessage>();
  let made = 0;
  const gateway: NewOwnerTaskGateway = {
    message: (id) => messages.get(id) ?? null,
    openedFrom: (thread) => opened.filter((t) => t.replyThread === thread),
    // The agent's own repo is `/own`; `/gone` is no repo, `/shut` is not its.
    repo: (_, folder) =>
      folder === "/gone"
        ? { problem: "`/gone` is not a git repository" }
        : { repo: (folder ?? "/own").replace(/\/sub$/, "") },
    mayWorkIn: (_, repo) => repo !== "/shut",
    toBe: ({ agent, thread, cause, tainted, workspace }) => {
      const id = `t_new${++made}`;
      const task = Task.create(
        {
          id,
          agent,
          requestedBy: "human",
          input: "-",
          replyThread: thread,
          cause,
          budgetUsd: 50,
          ...(tainted && { tainted: true }),
          ...(workspace && { workspace }),
        },
        "2027-01-01T00:00:00.000Z",
      );
      return {
        task,
        owner: {
          id,
          agent,
          state: "submitted",
          thread: task.thread,
          topTask: id,
          requesters: ["human"],
          chain: [id],
          budgetUsd: 50,
          leftUsd: 50,
          humanBudget: false,
          tainted,
          turns: 0,
          ...(workspace && { workspace }),
        },
      };
    },
    create: (task, input, opening: () => TaskOpening) => {
      opened.push({ ...task, input });
      w().ownerTasks.put({
        id: task.id,
        agent: task.agent,
        thread: task.thread,
        topTask: task.id,
        chain: [task.id],
        requesters: ["human"],
        leftUsd: 50,
        tainted: task.tainted === true,
      });
      const first = opening();
      firsts.push(first.body);
      first.sent("msg-first");
      return () => {};
    },
  };
  return { gateway, opened, firsts, messages };
}

function world() {
  let w: World;
  const made = opener(() => w);
  w = runWorld(made.gateway);
  return { w, ...made };
}

type Options = {
  trigger?: AskingMessage;
  tainted?: boolean;
  content?: unknown;
  budget?: number;
  approved?: boolean;
  dryRun?: boolean;
  /** A shape's name, instead of a drawn graph. */
  ref?: string;
  folder?: string;
};

/** The project of a repo is its folder's name: `/own` is `p1`. */
const projectOf = (repo: string) => (repo === "/own" ? "p1" : repo.slice(1));

const start = (w: World, o: Options = {}) =>
  w.start.execute(
    new ConversationStartRunCommand(
      { agent: "builder", project: "p1" },
      o.trigger ?? message(),
      o.tainted ?? false,
      o.ref
        ? { kind: "shape", ref: o.ref }
        : { kind: "drawn", content: o.content ?? graph() },
      {},
      o.budget,
      {},
      o.approved ?? false,
      o.dryRun ?? false,
      o.folder === undefined ? undefined : { folder: o.folder, projectOf },
    ),
  );

const said = (answer: unknown) => JSON.stringify(answer);

describe("a start outside a task", () => {
  it("opens a task of the agent for a human and starts the run in it", async () => {
    const { w, opened, firsts } = world();

    const answer = await start(w);

    if (answer.kind !== "started") throw new Error(said(answer));
    expect(opened).toHaveLength(1);
    const [task] = opened;
    expect(task).toMatchObject({
      agent: "builder",
      requestedBy: "human",
      replyThread: "th1",
      cause: "m1",
      budgetUsd: 50,
    });
    expect(task?.tainted).toBeUndefined();
    expect(answer.task).toBe(task?.id);
    expect(answer.run).toMatchObject({
      ownerAgent: "builder",
      ownerTask: task?.id,
    });
    // The words of the turn, quoted.
    expect(task?.input).toContain("> Run the flow.\n> For last week.");
    expect(task?.input).toContain("`th1`");
    expect(task?.input).toContain(`\`${answer.run.id}\``);
    // The first step is in the task's first message, and recorded on it.
    expect(firsts[0]).toContain(task?.input as string);
    expect(firsts[0]).toContain("has a step for you: `a`");
    expect(w.runs.attempts(answer.run.id)[0]?.by).toEqual({
      kind: "message",
      id: "msg-first",
    });
    expect(w.ownerThreads.sent).toEqual([]);
  });

  it("takes a schedule, and a tainted thread gives a tainted task", async () => {
    const { w, opened } = world();

    const answer = await start(w, {
      trigger: message({ from: "schedule:weekly" }),
      tainted: true,
    });

    expect(answer.kind).toBe("started");
    expect(opened[0]?.tainted).toBe(true);
  });

  it.each(["reviewer", "external:term", "source:github", "server"])(
    "refuses a message of %s and opens nothing",
    async (from) => {
      const { w, opened } = world();

      const answer = await start(w, { trigger: message({ from }) });

      expect(answer.kind).toBe("refused");
      expect(said(answer)).toContain(`this one answers \`${from}\``);
      expect(said(answer)).toContain("create_task");
      expect(opened).toEqual([]);
    },
  );

  it("refuses the human's answer to a question that an agent's message led to", async () => {
    const { w, opened, messages } = world();
    messages.set("m0", message({ id: "m0", from: "reviewer" }));

    const answer = await start(w, {
      trigger: message({ id: "m2", kind: "reply", cause: "m0" }),
    });

    expect(said(answer)).toContain("this one answers `reviewer`");
    expect(opened).toEqual([]);
  });

  it("quotes what was asked, not the approval that let it through", async () => {
    const { w, opened, messages } = world();
    messages.set("m0", message({ id: "m0", from: "schedule:weekly" }));

    await start(w, {
      trigger: message({
        id: "m2",
        kind: "reply",
        cause: "m0",
        body: "Approved: x. Retry it now.",
      }),
      approved: true,
    });

    expect(opened[0]?.input).toContain("> Run the flow.");
    expect(opened[0]?.input).not.toContain("Retry it now");
    expect(opened[0]?.input).toContain("`schedule:weekly`");
    expect(opened[0]?.cause).toBe("m2");
  });

  it("takes the human's own answer after a message of the server", async () => {
    const { w, opened, messages } = world();
    messages.set("m0", message({ id: "m0", from: "server" }));

    const answer = await start(w, {
      trigger: message({
        id: "m2",
        kind: "reply",
        cause: "m0",
        body: "Yes, again.",
      }),
    });

    expect(answer.kind).toBe("started");
    expect(opened[0]?.input).toContain("> Yes, again.");
  });

  it("leaves no task when the start is refused", async () => {
    const { w, opened } = world();

    const answer = await start(w, { budget: -1 });

    expect(answer.kind).toBe("refused");
    expect(opened).toEqual([]);
    expect(w.runs.ofOwnerTask("t_new1")).toEqual([]);
  });

  it("asks the gate with the task that is to be, and a never opens none", async () => {
    const { w, opened } = world();
    w.nodeTasks.answers.set("reviewer", {
      decision: "never",
      reason: "no",
      rule: "r",
    });

    const answer = await start(w, { content: graph({ agent: "reviewer" }) });

    expect(answer.kind).toBe("refused");
    expect(w.nodeTasks.asked[0]?.opens?.id).toBe(
      w.nodeTasks.asked[0]?.ownerTask,
    );
    expect(opened).toEqual([]);
  });

  it("opens none while it waits for an approval, and one when granted", async () => {
    const { w, opened } = world();
    // Above the approval limit of 10.
    const content = { ...graph(), limits: { budget_usd: 20 } };

    expect((await start(w, { content })).kind).toBe("approval");
    expect(opened).toEqual([]);

    const granted = await start(w, { content, approved: true });
    expect(granted.kind).toBe("started");
    expect(opened).toHaveLength(1);
  });

  it("stores nothing on a dry run", async () => {
    const { w, opened } = world();

    expect((await start(w, { dryRun: true })).kind).toBe("checked");
    expect(opened).toEqual([]);
  });

  it("says what to do instead in the thread of a task that has ended", async () => {
    const { w, opened } = world();
    w.ownerTasks.put({ state: "completed" });

    const answer = await w.start.execute(
      new StartRunCommand(
        { agent: "builder", task: "t1", project: "p1" },
        { kind: "drawn", content: graph() },
      ),
    );

    expect(said(answer)).toContain("is completed and starts nothing any more");
    expect(said(answer)).toContain("create_task");
    expect(opened).toEqual([]);
  });

  it("gives the new task the repo asked for, and its project", async () => {
    const { w, opened } = world();
    w.nodeTasks.answers.set("reviewer", {
      decision: "never",
      reason: "no",
      rule: "r",
    });

    const refused = await start(w, {
      content: graph({ agent: "reviewer" }),
      folder: "/x/sub",
    });
    expect(refused.kind).toBe("refused");
    expect(w.nodeTasks.asked[0]?.opens?.workspace).toBe("/x");

    const answer = await start(w, { folder: "/x/sub" });

    if (answer.kind !== "started") throw new Error(said(answer));
    expect(opened[0]?.workspace).toBe("/x");
    expect(answer.workspace).toBe("/x");
    expect(w.shapes.get(answer.run.shape.id)?.scope).toBe("project:x");
  });

  it.each([
    ["/gone", "`/gone` is not a git repository"],
    ["/shut", "may not work in `/shut`"],
  ])("refuses %s with the reason and stores nothing", async (folder, why) => {
    const { w, opened } = world();

    const answer = await start(w, { folder });

    expect(answer).toMatchObject({
      kind: "refused",
      problems: [{ at: "workspace" }],
    });
    expect(said(answer)).toContain(why);
    expect(opened).toEqual([]);
    expect(w.runs.ofOwnerTask("t_new1")).toEqual([]);
    expect(w.shapes.list()).toEqual([]);
  });

  it("shows the repo in an approval", async () => {
    const { w } = world();
    const content = { ...graph(), limits: { budget_usd: 20 } };

    const answer = await start(w, { content, folder: "/x/sub" });

    expect(answer).toMatchObject({ kind: "approval", workspace: "/x" });
  });

  /** A persistent shape of one project, under the graph's name. */
  function kept(w: World, id: string, scope: `project:${string}` | "global") {
    w.shapes.add({
      ...w.shape(graph()),
      id,
      scope,
      lifetime: "persistent",
      status: "active",
    } as unknown as Shape);
  }

  it.each([
    ["by name, with nothing else of that name", "flow", []],
    ["by id", "s-own", []],
    ["by name, with a global one to fall back to", "flow", ["s-global"]],
  ])(
    "says that a shape of the conversation's project is not that of another repo: %s",
    async (_, ref, also) => {
      const { w, opened } = world();
      kept(w, "s-own", "project:p1");
      for (const id of also) kept(w, id, "global");

      const answer = await start(w, { ref, folder: "/x" });

      expect(answer.kind).toBe("refused");
      expect(said(answer)).toContain("a shape of this conversation's project");
      expect(opened).toEqual([]);
    },
  );

  it("takes the shape that the other repo's project has under the name", async () => {
    const { w } = world();
    kept(w, "s-own", "project:p1");
    kept(w, "s-theirs", "project:x");

    const answer = await start(w, { ref: "flow", folder: "/x" });

    if (answer.kind !== "started") throw new Error(said(answer));
    expect(answer.run.shape.id).toBe("s-theirs");
  });

  it("takes a shape of the project when the repo is the agent's own", async () => {
    const { w } = world();
    kept(w, "s-own", "project:p1");

    const answer = await start(w, { ref: "flow", folder: "/own" });

    if (answer.kind !== "started") throw new Error(said(answer));
    expect(answer.run.shape.id).toBe("s-own");
  });

  it.each([
    ["/other", "/repo"],
    ["/gone", "/repo"],
    ["/other", undefined],
  ])("refuses %s in a task of the repo %s", async (folder, workspace) => {
    const { w } = world();
    w.ownerTasks.put({ workspace });

    const answer = await startInTask(w, folder);

    expect(answer).toMatchObject({
      kind: "refused",
      problems: [{ at: "workspace" }],
    });
    expect(w.runs.ofOwnerTask("t1")).toEqual([]);
  });

  it.each([
    ["/repo/sub", "/repo"],
    ["/own", undefined],
  ])("takes %s in a task of the repo %s", async (folder, workspace) => {
    const { w } = world();
    w.ownerTasks.put({ workspace });

    expect((await startInTask(w, folder)).kind).toBe("started");
  });

  const startInTask = (w: World, folder: string) =>
    w.start.execute(
      new StartRunCommand(
        { agent: "builder", task: "t1", project: "p1" },
        { kind: "drawn", content: graph() },
        {},
        undefined,
        {},
        false,
        false,
        folder,
      ),
    );

  it("opens one task for one message, and another for the next", async () => {
    const { w, opened } = world();

    const first = await start(w);
    const again = await start(w);
    const next = await start(w, { trigger: message({ id: "m9" }) });

    if (first.kind !== "started") throw new Error(said(first));
    expect(again).toEqual({
      kind: "opened-before",
      task: first.task,
      run: first.run.id,
    });
    expect(next.kind).toBe("started");
    expect(opened.map((t) => t.cause)).toEqual(["m1", "m9"]);
  });
});
