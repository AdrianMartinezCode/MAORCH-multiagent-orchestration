// `count-workflow-use`: how each agent comes by the workflows it runs. It says
// whether agents draw their own, or only use what is there.
import type { AgentWorkflowUse } from "../../domain/model/run-record.ts";
import type { CountWorkflowUsePort } from "../../ports/in/count-workflow-use.port.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { CountWorkflowUseQuery } from "./count-workflow-use.query.ts";

export class CountWorkflowUseUseCase implements CountWorkflowUsePort {
  constructor(
    private readonly runs: Pick<RunRepository, "list">,
    private readonly shapes: Pick<ShapeRepository, "list">,
  ) {}

  execute(_query: CountWorkflowUseQuery): readonly AgentWorkflowUse[] {
    const use = new Map<string, AgentWorkflowUse>();
    const add = (
      agent: string,
      what: "used" | "adapted" | "drawn" | "kept",
    ) => {
      const had = use.get(agent) ?? {
        agent,
        used: 0,
        adapted: 0,
        drawn: 0,
        kept: 0,
      };
      use.set(agent, { ...had, [what]: had[what] + 1 });
    };
    for (const run of this.runs.list({})) {
      // A nested run is a step of its parent's choice.
      if (!run.parent) add(run.ownerAgent, run.made);
    }
    for (const { origin } of this.shapes.list({ lifetimes: ["persistent"] })) {
      if (origin.kind === "agent") add(origin.id, "kept");
    }
    return [...use.values()].sort((a, b) => a.agent.localeCompare(b.agent));
  }
}
