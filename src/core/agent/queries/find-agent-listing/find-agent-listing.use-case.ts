import { AgentListing } from "../../domain/model/agent-listing.ts";
import type { FindAgentListingPort } from "../../ports/in/find-agent-listing.port.ts";
import type { AgentRepository } from "../../ports/out/agent.repository.ts";
import type { FindAgentListingQuery } from "./find-agent-listing.query.ts";

export class FindAgentListingUseCase implements FindAgentListingPort {
  constructor(private readonly agents: Pick<AgentRepository, "folders">) {}

  execute({ id }: FindAgentListingQuery): AgentListing | null {
    const folder = this.agents.folders().find((f) => f.id === id);
    if (!folder) return null;
    try {
      return AgentListing.of(folder, { spec: folder.load() });
    } catch (error) {
      return AgentListing.of(folder, { error });
    }
  }
}
