// The evals turn tools over the feature's use cases.
import { describe, expect, it } from "vitest";
import { GET_EVAL_ITEM } from "../../../src/features/evals/adapters/in/turn/item.tools.ts";
import {
  CANCEL_EVAL_RUN,
  GET_EVAL_RUN,
  GET_TASK_TRACE,
  LIST_EVAL_RUNS,
  RUN_EVAL,
} from "../../../src/features/evals/adapters/in/turn/run.tools.ts";
import { EvalItemRefusedError } from "../../../src/features/evals/domain/errors/eval-item-refused.error.ts";
import { EvalRunRefusedError } from "../../../src/features/evals/domain/errors/eval-run-refused.error.ts";
import { HeldOutTaskError } from "../../../src/features/evals/domain/errors/held-out-task.error.ts";
import { NotYourEvalRunError } from "../../../src/features/evals/domain/errors/not-your-eval-run.error.ts";
import type { FeatureTool } from "../../../src/features/types.ts";
import { toolAnswer } from "../../support/tool-answer.ts";

type Execute = (request: unknown) => unknown;

/** A turn's context whose evals use cases are the given functions. */
function ctxWith(
  runs: Record<string, Execute>,
  judging: Record<string, Execute> = {},
) {
  const ports = (fns: Record<string, Execute>) =>
    Object.fromEntries(
      Object.entries(fns).map(([name, execute]) => [name, { execute }]),
    );
  return {
    spec: { id: "evals-lead" },
    trigger: { thread: "task:t_1" },
    features: {
      evals: { runs: ports(runs), judging: ports(judging) },
    },
  } as unknown as Parameters<FeatureTool["execute"]>[1];
}

function actionOf(tool: FeatureTool, args: Record<string, unknown>) {
  const made = tool.toAction({ args } as Parameters<
    FeatureTool["toAction"]
  >[0]);
  if ("error" in made) throw new Error(made.error);
  return made.action;
}

const call = async (
  tool: FeatureTool,
  args: Record<string, unknown>,
  ctx: ReturnType<typeof ctxWith>,
) =>
  toolAnswer(() =>
    tool.execute(
      actionOf(tool, args),
      ctx,
      {} as Parameters<FeatureTool["execute"]>[2],
      {} as Parameters<FeatureTool["execute"]>[3],
    ),
  );

const fails = (error: Error) => () => {
  throw error;
};

describe("evals turn tools", () => {
  it("run_eval starts a run for the caller, to be told in its thread", async () => {
    const seen: unknown[] = [];
    const ctx = ctxWith({
      startEvalRun: (command) => {
        seen.push(command);
        return { runId: "er_1", done: new Promise(() => {}) };
      },
    });
    const args = { target: " dev ", suite: "capability", trials: 2, ref: "b" };

    expect(await call(RUN_EVAL, args, ctx)).toBe(
      "started run er_1; it goes on in the background and its end arrives as a message here, so end your turn when you have nothing else to do; read it with get_eval_run",
    );
    expect(seen).toMatchObject([
      {
        target: "dev",
        createdBy: "evals-lead",
        suite: "capability",
        trials: 2,
        ref: "b",
        replyThread: "task:t_1",
      },
    ]);
  });

  it("run_eval answers a refused run as an error text", async () => {
    const ctx = ctxWith({
      startEvalRun: fails(new EvalRunRefusedError("no cases")),
    });

    expect(await call(RUN_EVAL, { target: "dev" }, ctx)).toBe(
      "error: no cases",
    );
  });

  it("run_eval lets an error that is not a domain error through", async () => {
    const ctx = ctxWith({ startEvalRun: fails(new Error("disk full")) });

    await expect(call(RUN_EVAL, { target: "dev" }, ctx)).rejects.toThrow(
      "disk full",
    );
  });

  it("cancel_eval_run cancels as the caller", async () => {
    const seen: unknown[] = [];
    const ctx = ctxWith({ cancelEvalRun: (c) => void seen.push(c) });

    expect(await call(CANCEL_EVAL_RUN, { run_id: "er_1" }, ctx)).toBe(
      "canceling run er_1: its trial in flight is stopped and the rest are skipped; the end arrives as a message here",
    );
    expect(seen).toMatchObject([{ runId: "er_1", caller: "evals-lead" }]);
  });

  it("cancel_eval_run answers another agent's run as an error text", async () => {
    const ctx = ctxWith({
      cancelEvalRun: fails(new NotYourEvalRunError("er_1")),
    });

    expect(await call(CANCEL_EVAL_RUN, { run_id: "er_1" }, ctx)).toBe(
      "error: run er_1 was not started by you",
    );
  });

  it("the reads are eval_read actions named by their op", () => {
    expect([
      actionOf(LIST_EVAL_RUNS, {}),
      actionOf(GET_EVAL_RUN, { run_id: "er_1" }),
      actionOf(GET_TASK_TRACE, { task_id: "t_1", offset: 3 }),
    ]).toMatchObject([
      { kind: "eval_read", op: "runs" },
      { kind: "eval_read", op: "run" },
      { kind: "eval_read", op: "task" },
    ]);
  });

  it("get_eval_run reads as an outsider and says when there is no run", async () => {
    const seen: unknown[] = [];
    const ctx = ctxWith({
      getEvalRun: (query) => {
        seen.push(query);
        return null;
      },
    });

    expect(await call(GET_EVAL_RUN, { run_id: "er_9" }, ctx)).toBe(
      "error: no run er_9",
    );
    expect(seen).toMatchObject([{ runId: "er_9", outside: true }]);
  });

  it("list_eval_runs answers the runs of a target as JSON", async () => {
    const seen: unknown[] = [];
    const ctx = ctxWith({
      listEvalRuns: (query) => {
        seen.push(query);
        return [{ id: "er_1" }];
      },
    });

    expect(await call(LIST_EVAL_RUNS, { target: "dev" }, ctx)).toBe(
      '{"runs":[{"id":"er_1"}]}',
    );
    expect(seen).toMatchObject([{ target: "dev" }]);
  });

  it("get_task_trace answers the trace, a missing task or a held-out one", async () => {
    const ctx = ctxWith({
      getTaskTrace: (query) => {
        const { taskId, offset } = query as { taskId: string; offset?: number };
        if (taskId === "t_held") throw new HeldOutTaskError(taskId);
        return taskId === "t_1" ? `trace from ${offset}` : null;
      },
    });
    const trace = (args: Record<string, unknown>) =>
      call(GET_TASK_TRACE, args, ctx);

    expect(await trace({ task_id: "t_1", offset: 3 })).toBe("trace from 3");
    expect(await trace({ task_id: "t_9" })).toBe("error: no task t_9");
    expect(await trace({ task_id: "t_held" })).toBe(
      `error: ${new HeldOutTaskError("t_held").message}`,
    );
  });

  it("get_eval_item answers a found item as JSON", async () => {
    const item = { taskId: "t_1", input: "i", result: "r", trajectory: [] };
    const seen: unknown[] = [];
    const ctx = ctxWith(
      {},
      {
        getEvalItem: (query) => {
          seen.push(query);
          return item;
        },
      },
    );

    expect(await call(GET_EVAL_ITEM, { item: "t_1:tone" }, ctx)).toBe(
      JSON.stringify(item),
    );
    expect(seen).toMatchObject([{ ref: "t_1:tone" }]);
  });

  it("get_eval_item refuses a bad item before and after the gate", async () => {
    const ctx = ctxWith(
      {},
      { getEvalItem: fails(new EvalItemRefusedError("no task t_9")) },
    );
    const action = actionOf(GET_EVAL_ITEM, { item: "t_9:tone" });

    expect(await GET_EVAL_ITEM.prepare?.(action, ctx)).toEqual({
      error: "no task t_9",
    });
    expect(await call(GET_EVAL_ITEM, { item: "t_9:tone" }, ctx)).toBe(
      "no task t_9",
    );
  });
});
