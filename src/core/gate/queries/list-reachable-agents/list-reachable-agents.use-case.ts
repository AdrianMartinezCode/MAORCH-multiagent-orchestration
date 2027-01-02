import type {
  ListReachableAgentsPort,
  ReachableAgents,
} from "../../ports/in/list-reachable-agents.port.ts";
import type { ReachReader } from "../../ports/out/reach.reader.ts";
import type { ListReachableAgentsQuery } from "./list-reachable-agents.query.ts";

export class ListReachableAgentsUseCase implements ListReachableAgentsPort {
  constructor(
    private readonly reach: Pick<ReachReader, "messages" | "tasks">,
  ) {}

  execute({ only }: ListReachableAgentsQuery): ReachableAgents {
    return {
      messages: this.reach.messages(),
      tasks: only === "messages" ? {} : this.reach.tasks(),
    };
  }
}
