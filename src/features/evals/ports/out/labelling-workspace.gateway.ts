// The folder a labelling task works in. Evals asks through a port of its own:
// it makes its task itself, with a root and a spec that it already holds.
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

export interface LabellingWorkspaceGateway {
  /**
   * The workspace the labeller's task gets: the repo top of `requested`, or
   * none for the agent's default; an error when it cannot work there. A
   * relative path is read from `root`.
   */
  taskWorkspace(
    root: string,
    target: AgentSpec,
    requested: string | undefined,
  ): { workspace?: string } | { error: string };
}
