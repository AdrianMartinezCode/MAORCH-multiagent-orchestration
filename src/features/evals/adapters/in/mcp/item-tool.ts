// What labelling (`label-tools.ts`, the timer) and the label queue still read of
// items and traces from the store; `get_eval_item` asks its use case
// (adapters/in/turn/item.tools.ts).
import type { FindAgentPort } from "../../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import type { PluginRoot } from "../../../../../core/plugin/domain/model/plugin-root.ts";
import { type ItemSource, isLabeller } from "../../../app/item.ts";
import type { TraceSource } from "../../../app/trace.ts";
import { loadRubrics } from "../../out/fs/rubrics.ts";

/** An item's parts from a store, the rubric files and the agents. */
export function itemSource(
  store: Pick<ChainContext["store"], "tasks" | "evals">,
  {
    projectRoot,
    agents,
  }: { projectRoot: PluginRoot; agents: { find: FindAgentPort } },
): ItemSource {
  const { tasks, evals } = store;
  const rubrics = loadRubrics(projectRoot.definitionsDir).rubrics;
  return {
    task: (id) => tasks.get(id),
    trajectory: (thread) => evals.trajectory(thread),
    rubric: (name) => {
      const r = rubrics.get(name);
      return r ? { name: r.name, sha: r.sha, text: r.text } : null;
    },
    labeller: (agent) =>
      isLabeller(agent, agents.find.execute(new FindAgentQuery(agent))),
  };
}

/** What the trace reader (app/trace.ts) reads of tasks, steps and runs. */
export const traceSource = (ctx: ChainContext): TraceSource =>
  traceSourceOf(ctx.store);

/** The same, from a store. */
export function traceSourceOf(
  store: Pick<ChainContext["store"], "tasks" | "evals">,
): TraceSource {
  const { tasks, evals } = store;
  return {
    task: (id) => tasks.get(id) ?? null,
    chain: (id) => tasks.chain(id),
    trajectory: (thread) => evals.trajectory(thread),
    suiteOf: (runId) => evals.getRun(runId)?.suite ?? null,
  };
}
