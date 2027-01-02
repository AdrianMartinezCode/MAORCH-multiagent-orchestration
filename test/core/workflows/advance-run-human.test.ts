import { describe, expect, it } from "vitest";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { Decision } from "../../../src/features/workflows/domain/model/run-hold.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  advance,
  attemptsOf,
  done,
  edge,
  endStep,
  run,
  startIn,
  step,
  toOwner,
  type World,
} from "./support/engine-run.ts";
import { content } from "./support/shape-use-cases.ts";

const human = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: "human",
  instructions: `Decide ${id}`,
  outcomes: ["approve", "change"],
  ...extra,
});

const ends = (from: string, ...ons: string[]) =>
  ons.map((on) => edge(from, "done", on));

const one = (extra: Record<string, unknown> = {}) => ({
  nodes: [human("a", extra), endStep("done")],
  edges: ends("a", "approve", "change"),
});

/** `a`, an agent, then `b` and `c` at once. */
type Forked = { id: string; outcomes: readonly string[] };

const fork = (b: Forked, c: Forked) => ({
  nodes: [step("a"), b, c, endStep("done")],
  edges: [
    edge("a", "b"),
    edge("a", "c"),
    ...ends("b", ...b.outcomes),
    ...ends("c", ...c.outcomes),
  ],
});

const owner = { agent: "builder", task: "t1" };

const KINDS = [
  ["human", ["human"]],
  ["caller", ["lead"]],
] as const;

type Requesters = readonly string[];

const busy = (w: World, extra: { waitsOnHuman?: boolean } = {}) =>
  w.ownerThreads.states.set("th1", {
    quiet: false,
    openSubtasks: false,
    ...extra,
  });

const change = (w: World, extra: Parameters<World["ownerTasks"]["put"]>[0]) =>
  w.ownerTasks.put({ ...w.ownerTasks.find("t1"), ...extra });

async function going(
  graph: Record<string, unknown> = one(),
  requesters: Requesters = ["human"],
) {
  const w = runWorld();
  w.ownerTasks.put({ requesters: [...requesters] as never });
  await startIn(w, graph);
  // The owner is at work, so nothing reminds it.
  busy(w);
  await advance(w);
  return w;
}

const last = (w: World, node = "a") => attemptsOf(w, node).at(-1);

/** The person answers the one open question. */
function answerOpen(w: World, text: string) {
  expect(w.questions.open()).toHaveLength(1);
  w.questions.answer(text);
}

const decide = (
  w: World,
  decision: Decision,
  node = "a",
  by: typeof owner | "human" = owner,
  id = run(w).id,
) => w.decide.execute(new DecideNodeCommand(by, id, node, decision)).kind;

const adv = (w: World, id: string) =>
  w.advance.execute(new AdvanceRunCommand(id));

const runOf = (w: World, id: string) => w.runs.get(id);

describe.each(KINDS)("advance-run: human steps, asking the %s", (to, from) => {
  it("asks a due step once, with the outcomes as options", async () => {
    const w = await going(one(), from);
    for (let i = 0; i < 4; i++) await advance(w);
    expect(w.questions.asked).toMatchObject([
      {
        to,
        owner: { task: "t1", agent: "builder", thread: "th1" },
        question: { options: ["approve", "change"], multiple: false },
      },
    ]);
    expect(last(w)).toMatchObject({
      state: "running",
      by: { kind: "question", id: "q-1" },
    });
  });

  it.each([
    ["ship", "ship", undefined, ""],
    ["ship — looks good", "ship", undefined, "looks good"],
    ["ship, rework", "rework", ["ship", "rework"], ""],
    ["ship, rework — both", "rework", ["ship", "rework"], "both"],
  ])(
    "ends the step on the clear answer %s",
    async (answer, outcome, choices, text) => {
      const outcomes = ["ship", "rework"];
      const w = await going(
        {
          nodes: [
            human("a", { outcomes, multiple: choices !== undefined }),
            endStep("done"),
          ],
          edges: ends("a", ...outcomes),
        },
        from,
      );
      answerOpen(w, answer);
      await advance(w);
      expect(last(w)).toMatchObject({ state: "ended", outcome });
      expect(last(w)?.outputs).toEqual({ text, ...(choices && { choices }) });
    },
  );

  it.each([false, true])(
    "holds an unclear answer for the owner, who takes it (multiple: %s)",
    async (multiple) => {
      const w = await going(one({ multiple }), from);
      answerOpen(w, "not sure yet");
      await advance(w);
      expect(last(w)?.state).toBe("held");
      expect(toOwner(w).at(-1)?.body).toContain("not sure yet");
      const own = { text: "mine", ...(multiple && { choices: ["approve"] }) };
      expect(decide(w, { kind: "take", on: "approve", outputs: own })).toBe(
        "refused",
      );
      expect(decide(w, { kind: "take", on: "approve" })).toBe("decided");
      await advance(w);
      expect(last(w)).toMatchObject({ state: "ended", outcome: "approve" });
      expect(last(w)?.outputs).toEqual({
        text: "not sure yet",
        ...(multiple && { choices: ["approve"] }),
      });
    },
  );

  const spentable = {
    nodes: [step("a"), human("h"), endStep("done")],
    edges: [
      edge("a", "h"),
      edge("h", "done", "approve"),
      { from: "h", to: "a", on: "change", max_times: 2 },
      edge("h", "done", "exhausted"),
    ],
  };

  it("does not offer `exhausted` as what an unclear answer means", async () => {
    const w = await going(spentable, from);
    done(w, "a");
    await advance(w);
    answerOpen(w, "not sure yet");
    await advance(w);
    expect(last(w, "h")?.state).toBe("held");
    expect(toOwner(w).at(-1)?.body).toContain("approve");
    expect(toOwner(w).at(-1)?.body).not.toContain("exhausted");
    expect(decide(w, { kind: "take", on: "exhausted" }, "h")).toBe("refused");
    expect(last(w, "h")?.state).toBe("held");
    expect(decide(w, { kind: "take", on: "approve" }, "h")).toBe("decided");
  });

  it("asks anew when the owner decides again", async () => {
    const w = await going(one(), from);
    answerOpen(w, "not sure yet");
    await advance(w);
    expect(decide(w, { kind: "again" })).toBe("decided");
    await advance(w);
    expect(w.questions.asked).toHaveLength(2);
    expect(w.questions.open()).toHaveLength(1);
    expect(w.questions.asked[1]?.question.text).toMatch(/round 2/i);
  });

  it("lets the owner take only the answered outcome of an edge to it", async () => {
    const graph = {
      nodes: [human("a"), endStep("done")],
      edges: [...ends("a", "approve", "change"), edge("a", "$owner", "change")],
    };
    const w = await going(graph, from);
    answerOpen(w, "change");
    await advance(w);
    expect(last(w)?.state).toBe("held");
    expect(decide(w, { kind: "take", on: "approve" })).toBe("refused");
    expect(decide(w, { kind: "take", on: "change" })).toBe("decided");
    await advance(w);
    expect(run(w).status).toBe("ended");
  });

  it("holds a dismissed question for the owner, with a reason", async () => {
    const w = await going(one(), from);
    expect(w.questions.open()).toHaveLength(1);
    w.questions.dismiss();
    await advance(w);
    expect(last(w)).toMatchObject({
      state: "held",
      reason: expect.any(String),
    });
    expect(toOwner(w)).toHaveLength(1);
  });

  const dismissed = async () => {
    const w = await going(one(), from);
    w.questions.dismiss();
    await advance(w);
    return w;
  };

  // With outputs, so that only the dismissal can be why a `take` is refused.
  const approval: Decision = {
    kind: "take",
    on: "approve",
    outputs: { text: "fine" },
  };

  it.each([approval, { kind: "skip" } as const])(
    "refuses the owner $kind on a dismissed question",
    async (decision) => {
      const w = await dismissed();
      expect(decide(w, decision)).toBe("refused");
      expect(last(w)?.state).toBe("held");
    },
  );

  it("lets the owner ask a dismissed question again", async () => {
    const w = await dismissed();
    expect(decide(w, { kind: "again" })).toBe("decided");
    await advance(w);
    expect(w.questions.asked).toHaveLength(2);
    expect(w.questions.open()).toHaveLength(1);
  });

  it("lets the owner end the run on a dismissed question", async () => {
    const w = await dismissed();
    expect(decide(w, { kind: "end" })).toBe("decided");
    await advance(w);
    expect(run(w).status).toBe("ended");
  });

  it.each([approval, { kind: "skip" } as const])(
    "lets the human $kind on a dismissed question",
    async (decision) => {
      const w = await dismissed();
      expect(decide(w, decision, "a", "human")).toBe("decided");
    },
  );

  it("offers the owner only again and end on a dismissed question", async () => {
    const w = await dismissed();
    const body = toOwner(w).at(-1)?.body;
    expect(body).toContain('decision: "again"');
    expect(body).toContain('decision: "end"');
    expect(body).not.toContain('decision: "take"');
    expect(body).not.toContain('decision: "skip"');
  });

  it.each(["canceled", "completed"] as const)(
    "cancels the run and takes the question back when the task is %s",
    async (state) => {
      const w = await going(one(), from);
      expect(w.questions.open()).toHaveLength(1);
      change(w, { state });
      await advance(w);
      expect(run(w).status).toBe("canceled");
      expect(w.questions.open()).toEqual([]);
    },
  );

  it.each([
    [
      "cancel-run",
      async (w: World) => {
        await w.cancel.execute(new CancelRunCommand(run(w).id, "human"));
      },
    ],
    [
      "the turns nearly used up",
      async (w: World) => {
        change(w, { turns: 27 });
        await advance(w);
      },
    ],
    [
      "the hours of the run passed",
      async (w: World) => {
        w.clock.pass(61);
        await advance(w);
      },
    ],
  ])("takes the question back on %s", async (_, stop) => {
    const w = await going({ ...one(), limits: { hours: 1 } }, from);
    expect(w.questions.open()).toHaveLength(1);
    await stop(w);
    expect(w.questions.open()).toEqual([]);
    expect(run(w).status).not.toBe("open");
    if (to === "caller") {
      expect(w.ownerTasks.find("t1")?.state).toBe("working");
    }
  });

  it("takes the question back when the owner ends the run at another step", async () => {
    const w = await going(
      fork(human("b"), step("c", { agent: "reviewer", retry: 0 })),
      from,
    );
    done(w, "a");
    await advance(w);
    expect(w.questions.open()).toHaveLength(1);
    w.nodeTasks.set("task-2", { state: "failed", error: "boom" });
    await advance(w);
    expect(decide(w, { kind: "end" }, "c")).toBe("decided");
    await advance(w);
    expect(w.questions.open()).toEqual([]);
    expect(run(w).status).not.toBe("open");
  });

  it.each([
    [{ kind: "take", on: "approve", outputs: { text: "by hand" } }, 0],
    [{ kind: "skip" }, 0],
    [{ kind: "again" }, 1],
    [{ kind: "end" }, 0],
  ] as const)(
    "lets the human decide the open step itself: %j",
    async (decision, open) => {
      const w = await going(one(), from);
      expect(decide(w, decision, "a", "human")).toBe("decided");
      await advance(w);
      expect(w.questions.withdrawn).toEqual(["q-1"]);
      expect(w.questions.open()).toHaveLength(open);
    },
  );

  it("lets the owner only end the run at an open step", async () => {
    const w = await going(one(), from);
    expect(w.questions.open()).toHaveLength(1);
    expect(
      decide(w, { kind: "take", on: "approve", outputs: { text: "" } }),
    ).toBe("refused");
    expect(w.questions.open()).toHaveLength(1);
    expect(decide(w, { kind: "end" })).toBe("decided");
    await advance(w);
    expect(w.questions.open()).toEqual([]);
  });

  it("hands out agent steps while a question is open", async () => {
    const w = await going(fork(human("b"), step("c")), from);
    done(w, "a");
    await advance(w);
    expect(w.questions.open()).toHaveLength(1);
    expect(last(w, "c")?.state).toBe("running");
  });

  it("neither reminds the owner nor closes the question on no budget", async () => {
    const w = await going(one(), from);
    w.ownerThreads.states.delete("th1");
    change(w, { leftUsd: 0 });
    for (let i = 0; i < 4; i++) {
      w.clock.pass(10);
      await advance(w);
    }
    expect(toOwner(w)).toEqual([]);
    expect(w.questions.open()).toHaveLength(1);
    expect(run(w).status).toBe("open");
  });

  it.each([
    [
      "asks when an outcome leads to an end",
      one(),
      { asked: 1, status: "open" },
    ],
    [
      "asks when an outcome leads to a question that leads to an end",
      {
        nodes: [human("a"), human("b"), endStep("done")],
        edges: [
          edge("a", "b", "approve"),
          edge("a", "b", "change"),
          ...ends("b", "approve", "change"),
        ],
      },
      { asked: 1, status: "open" },
    ],
    [
      "stops the run when only agent steps follow",
      {
        nodes: [human("a"), step("b"), endStep("done")],
        edges: [
          edge("a", "b", "approve"),
          edge("a", "b", "change"),
          edge("b", "done"),
        ],
      },
      { asked: 0, status: "ended" },
    ],
  ])("with the budget used up, %s", async (_, graph, expected) => {
    const w = runWorld();
    w.ownerTasks.put({ requesters: [...from] as never });
    await startIn(w, graph);
    busy(w);
    change(w, { leftUsd: 0 });
    await advance(w);
    expect({
      asked: w.questions.asked.length,
      status: run(w).status,
    }).toEqual(expected);
  });
});

describe("advance-run: human steps", () => {
  it("offers no options for more than six outcomes", async () => {
    const outcomes = ["a1", "a2", "a3", "a4", "a5", "a6", "a7"];
    const w = await going({
      nodes: [human("a", { outcomes }), endStep("done")],
      edges: ends("a", ...outcomes),
    });
    expect(w.questions.asked).toMatchObject([{ question: { options: [] } }]);
  });

  it.each([
    ["human", ["human"], true, "human"],
    ["an agent", ["lead"], true, "caller"],
    ["an outside session", ["external:x"], true, "caller"],
    ["an agent that gets no notices", ["lead"], false, "human"],
  ] as const)(
    "asks for a task of %s the right one",
    async (_, requesters, notifies, to) => {
      const w = runWorld();
      w.ownerTasks.put({
        requesters: [...requesters] as never,
        ...(!notifies && { notifiesCaller: false }),
      });
      await startIn(w, one());
      await advance(w);
      expect(w.questions.asked.map((q) => q.to)).toEqual([to]);
    },
  );

  it.each([
    ["caller", { asks: "caller" }, "caller"],
    ["human", { asks: "human" }, "human"],
    ["absent", {}, "caller"],
  ])(
    "asks for a task of an outside session as `asks` says: %s",
    async (_, extra, to) => {
      const w = runWorld();
      w.ownerTasks.put({ requesters: ["external:x"] as never });
      await startIn(w, one(extra));
      await advance(w);
      expect(w.questions.asked.map((q) => q.to)).toEqual([to]);
    },
  );

  it("waits with `asks: human` too while the task's own question is open", async () => {
    const w = runWorld();
    w.ownerTasks.put({ requesters: ["external:x"] as never });
    await startIn(w, one({ asks: "human" }));
    change(w, { state: "input-required" });
    await advance(w);
    expect(w.questions.asked).toEqual([]);
  });

  it("asks the caller when the task is a step of another run", async () => {
    const w = runWorld();
    w.ownerTasks.put({
      requesters: ["lead"] as never,
      notifiesCaller: false,
    });
    const id = await startIn(w, one());
    w.ownerTasks.put({ id: "t0", topTask: "t0", thread: "th0" });
    const outer = await w.start.execute(
      new StartRunCommand(
        { agent: "builder", task: "t0", project: "p1" },
        { kind: "drawn", content: content() },
      ),
    );
    if (outer.kind !== "started") throw new Error(JSON.stringify(outer));
    w.runs.addAttempt({
      runId: outer.run.id,
      node: "a",
      execution: 1,
      try: 1,
      state: "running",
      by: { kind: "task", id: "t1" },
      costUsd: 0,
      told: false,
      reminded: false,
    });
    await adv(w, id);
    expect(w.questions.asked.map((q) => q.to)).toEqual(["caller"]);
  });

  describe.each(KINDS)("one question at a time, asking the %s", (_, from) => {
    it("asks the second step of a run after the first is answered", async () => {
      const w = await going(fork(human("b"), human("c")), from);
      done(w, "a");
      await advance(w);
      await advance(w);
      expect(w.questions.asked).toHaveLength(1);
      expect(last(w, "c")).toMatchObject({
        state: "waiting",
        reason: expect.any(String),
      });
      w.questions.answer("approve");
      await advance(w);
      await advance(w);
      expect(w.questions.asked).toHaveLength(2);
      expect(last(w, "c")?.state).toBe("running");
    });

    it("asks for another run of the task after the first is answered", async () => {
      const w = runWorld();
      w.ownerTasks.put({ requesters: [...from] as never });
      const first = await startIn(w, one());
      const second = await startIn(w, one());
      busy(w);
      await adv(w, first);
      await adv(w, second);
      expect(w.questions.asked).toHaveLength(1);
      expect(w.runs.attempts(second)).toMatchObject([
        { state: "waiting", reason: expect.any(String) },
      ]);
      w.questions.answer("approve");
      await adv(w, first);
      await adv(w, second);
      expect(w.questions.asked).toHaveLength(2);
    });

    it.each([
      [
        "the task waits for input",
        (w: World) => change(w, { state: "input-required" }),
        (w: World) => change(w, { state: "working" }),
      ],
      [
        "its thread waits on the human",
        (w: World) => busy(w, { waitsOnHuman: true }),
        (w: World) => busy(w),
      ],
    ])("waits while %s", async (_, block, clear) => {
      const w = runWorld();
      w.ownerTasks.put({ requesters: [...from] as never });
      await startIn(w, one());
      busy(w);
      block(w);
      await advance(w);
      expect(w.questions.asked).toEqual([]);
      expect(last(w)).toMatchObject({
        state: "waiting",
        reason: expect.any(String),
      });
      clear(w);
      await advance(w);
      expect(w.questions.asked).toHaveLength(1);
    });
  });
});

describe("advance-run: the owner's runs and steps", () => {
  it("decides the step of an asking task that was just canceled", async () => {
    const w = await going({
      nodes: [step("a"), endStep("done")],
      edges: [edge("a", "done")],
    });
    w.nodeTasks.set("task-1", { state: "input-required", question: "Which?" });
    await advance(w);
    w.nodeTasks.set("task-1", { state: "canceled" });
    expect(decide(w, { kind: "again" })).toBe("decided");
  });

  const failing = {
    nodes: [step("a", { retry: 0 }), endStep("done")],
    edges: [edge("a", "done")],
  };
  const mine = {
    nodes: [step("a", { agent: "$owner" }), endStep("done")],
    edges: [edge("a", "done")],
  };
  const asking = {
    nodes: [step("a"), endStep("done")],
    edges: [edge("a", "done")],
  };

  /** A world that knows the id of run B. */
  type Two = World & { b: string };

  /** Each makes B wait for the owner, and the owner then act in B. */
  const ACTS = [
    [
      "decides",
      failing,
      (w: Two) =>
        w.nodeTasks.set(w.runs.attempts(w.b)[0]?.by?.id ?? "", {
          state: "failed",
          error: "boom",
        }),
      (w: Two) =>
        expect(decide(w, { kind: "take", on: "done" }, "a", owner, w.b)).toBe(
          "decided",
        ),
    ],
    [
      "calls finish_node",
      mine,
      () => {},
      (w: Two) =>
        expect(
          w.finishNode.execute(
            new FinishNodeCommand(owner, "done", {}, { run: w.b, node: "a" }),
          ).kind,
        ).toBe("stored"),
    ],
    [
      "replies",
      asking,
      (w: Two) =>
        w.nodeTasks.set(w.runs.attempts(w.b)[0]?.by?.id ?? "", {
          state: "input-required",
          question: "Which?",
        }),
      async (w: Two) => {
        const task = w.runs.attempts(w.b)[0]?.by?.id ?? "";
        w.nodeTasks.set(task, { state: "working" });
        await adv(w, w.b);
        const agent = w.nodeTasks.state(task)?.agent ?? "";
        w.finishNode.execute(new FinishNodeCommand({ agent, task }, "done"));
        w.nodeTasks.set(task, { state: "completed" });
      },
    ],
  ] as const;

  describe.each([true, false])("reminded for both: %s", (both) => {
    it.each(ACTS)(
      "reminds for run A once more after the owner %s in run B",
      async (_, graph, waits, acts) => {
        const w = runWorld() as Two;
        const a = await startIn(w, failing);
        await adv(w, a);
        w.nodeTasks.set("task-1", { state: "failed", error: "boom" });
        const startB = async () => {
          w.b = await startIn(w, graph);
          await adv(w, w.b);
          waits(w);
          // An owner step was handed out already: once more would remind.
          if (graph !== mine) await adv(w, w.b);
        };
        await adv(w, a);
        if (both) await startB();
        await adv(w, a);
        if (both) await adv(w, w.b);
        else await startB();
        await acts(w);
        await adv(w, w.b);
        const before = toOwner(w).length;
        await adv(w, a);
        expect(runOf(w, a)?.status).toBe("open");
        expect(toOwner(w)).toHaveLength(before + 1);
      },
    );
  });

  it("stops both runs on low turns at one advance, with one message", async () => {
    const w = runWorld();
    const first = await startIn(w, asking);
    const second = await startIn(w, asking);
    await adv(w, first);
    await adv(w, second);
    change(w, { turns: 27 });
    const before = toOwner(w).length;
    await adv(w, first);
    expect(runOf(w, first)?.status).not.toBe("open");
    expect(runOf(w, second)?.status).not.toBe("open");
    const sent = toOwner(w).slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toContain(first);
    expect(sent[0]?.body).toContain(second);
  });
});
