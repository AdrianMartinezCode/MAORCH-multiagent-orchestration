import type {
  ListReachableAgentsPort,
  ReachableAgents,
} from "../../ports/in/list-reachable-agents.port.ts";
import type { ReachReader } from "../../ports/out/reach.reader.ts";

export class ListReachableAgentsUseCase implements ListReachableAgentsPort {
  constructor(private readonly reach: ReachReader) {}

  execute(): ReachableAgents {
    return { messages: this.reach.messages(), tasks: this.reach.tasks() };
  }
}
