// What the dispatcher tests start from: an in-memory store, the deps of a
// labelling tick and the rows they seed. Call `reset` before each test.
import { resolve } from "node:path";
import { gitWorkspace } from "../../../src/adapters/out/git/workspace.ts";
import { SqliteStore } from "../../../src/adapters/out/sqlite/sqlite-store.ts";
import type { FindAgentQuery } from "../../../src/core/agent/queries/find-agent/find-agent.query.ts";
import { loadRubrics } from "../../../src/features/evals/adapters/out/fs/rubrics.ts";
import { splitOf } from "../../../src/features/evals/domain/model/judge.ts";
import { moveTask, seedTask } from "../../support/seed-task.ts";
import { taskPorts } from "../../support/tasks.ts";
import { judge } from "./label-seed.ts";

export const repo = resolve(".");
export const MISSING = "/nonexistent/project";
/** The version of the `overall` rubric as the dispatcher loads it. */
export const CURRENT = loadRubrics(repo).rubrics.get("overall")?.sha as string;
// Loaded per call, so each test reports the missing module on its own.
export const mod = () =>
  import("../../../src/features/evals/adapters/in/timer/labelling.ts");
type Deps = Parameters<Awaited<ReturnType<typeof mod>>["labellingTick"]>[0];

export let store: SqliteStore;
export let specs: Record<string, object>;
export let events: { type: string }[];
export let timers: number[];
export let nextTaskId: () => string;
export const setNextTaskId = (make: () => string) => {
  nextTaskId = make;
};
let n = 0;

export function reset(): void {
  store = new SqliteStore(":memory:");
  events = [];
  timers = [];
  nextTaskId = () => `t_new${n++}`;
  specs = {
    "eval-labeller": {
      route: "claude-code",
      labelsEvals: true,
      maxBudgetUsd: 1,
      workspace: repo,
      workspaces: ["~", "/"],
    },
    builder: { route: "claude-code", workspace: MISSING },
  };
}

const publisher = () => ({
  publish: (e: { type: string }) => {
    events.push(e);
  },
  subscribe: () => () => {},
});

export const deps = () =>
  ({
    store,
    tasks: taskPorts(store, publisher()),
    projectRoot: { repoDir: repo, definitionsDir: repo },
    agents: {
      find: {
        execute: ({ id }: FindAgentQuery) => ({ id, ...specs[id] }),
      },
    },
    ids: { uuid: () => `id_${n++}`, taskId: () => nextTaskId() },
    events: publisher(),
    clock: {
      now: () => Date.now(),
      every: (ms: number) => {
        timers.push(ms);
        return () => {};
      },
    },
    workspace: gitWorkspace,
  }) as unknown as Deps;

export function seed(
  id: string,
  o: {
    agent?: string;
    by?: "human" | "evals:e_h";
    parent?: string;
    workspace?: string;
    input?: string;
  } = {},
) {
  seedTask(store.tasks, {
    id,
    agent: o.agent ?? "builder",
    requestedBy: o.by ?? "human",
    input: o.input ?? "do it",
    ...(o.parent && { parentTaskId: o.parent }),
    ...(o.workspace && { workspace: o.workspace }),
  });
}
/** A judged task for each id, judged one hour apart in the order given. */
export function queue(...ids: string[]) {
  ids.forEach((id, i) => {
    seed(id);
    judge(store.evals, id, "fail", { at: `2026-12-19T1${i}:00:00.000Z` });
  });
}
export const settings = (patch: object = {}) =>
  store.evals.setLabellingSettings({ enabled: true, ...patch });
export const tick = async () => (await mod()).labellingTick(deps(), Date.now());
export const made = (by: "evals:label" | "evals:label-trial" = "evals:label") =>
  store.tasks.list({ requestedBy: by });
export const jobs = () => store.evals.labelJobs();
export function end(
  id: string,
  state: "completed" | "failed" | "canceled",
  error?: string,
) {
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, state, { ...(error && { error }) });
}
export function human(taskId: string) {
  store.evals.addLabel({
    id: `l_${n++}`,
    taskId,
    rubric: "overall",
    verdict: "pass",
    by: "human",
    split: splitOf(taskId),
    at: new Date().toISOString(),
  });
}
export function holdOut(taskId: string) {
  store.evals.createRun({
    id: "e_h",
    target: "builder",
    suite: "holdout",
    kind: "regression",
    gitSha: null,
    dirty: false,
    trials: 1,
    status: "completed",
    costUsd: 0,
    createdBy: "human",
    startedAt: "2026-12-19T08:00:00.000Z",
    endedAt: null,
    pid: null,
    host: null,
  });
  seed(taskId, { by: "evals:e_h" });
  judge(store.evals, taskId, "fail");
}
