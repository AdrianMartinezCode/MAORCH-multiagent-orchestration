// What the old runner service (adapters/out/system/service.ts) still reads of an
// item from the store; `get_eval_item` asks its use case
// (adapters/in/turn/item.tools.ts).
import type { FindAgentPort } from "../../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import type { PluginRoot } from "../../../../../core/plugin/domain/model/plugin-root.ts";
import { type ItemSource, isLabeller } from "../../../app/item.ts";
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
