import type { CheckAgentFolderPort } from "../../ports/in/check-agent-folder.port.ts";
import type { ReachReader } from "../../ports/out/reach.reader.ts";
import type { CheckAgentFolderQuery } from "./check-agent-folder.query.ts";

export class CheckAgentFolderUseCase implements CheckAgentFolderPort {
  constructor(private readonly reach: Pick<ReachReader, "mayWorkIn">) {}

  execute({ agent, folder }: CheckAgentFolderQuery): boolean {
    return this.reach.mayWorkIn(agent, folder);
  }
}
