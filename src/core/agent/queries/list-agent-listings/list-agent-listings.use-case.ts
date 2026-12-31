import { AgentListing } from "../../domain/model/agent-listing.ts";
import type { ListAgentListingsPort } from "../../ports/in/list-agent-listings.port.ts";
import type { AgentRepository } from "../../ports/out/agent.repository.ts";
import type { ListAgentListingsQuery } from "./list-agent-listings.query.ts";

export class ListAgentListingsUseCase implements ListAgentListingsPort {
  constructor(private readonly agents: Pick<AgentRepository, "folders">) {}

  execute(_query: ListAgentListingsQuery): AgentListing[] {
    return this.agents.folders().map((folder) => {
      // One broken agent hides no other.
      try {
        return AgentListing.of(folder, { spec: folder.load() });
      } catch (error) {
        return AgentListing.of(folder, { error });
      }
    });
  }
}
