import type { ToolOfferReader } from "../../../core/turn/ports/out/tool-offer.reader.ts";
import { registry } from "../../../features/registry.ts";
import type { FeatureRepositories } from "../../../features/types.ts";

/** Asks a feature tool's `offeredIn`; any other tool is offered in every turn. */
export class RegistryToolOfferReader implements ToolOfferReader {
  constructor(private readonly repositories: FeatureRepositories) {}

  isOffered(tool: string, turn: { agent: string; thread: string }): boolean {
    return (
      registry.tools.get(tool)?.offeredIn?.(this.repositories, turn) ?? true
    );
  }
}
