import { join } from "node:path";
import { corePluginRoot } from "../../../core/plugin/domain/model/plugin-root.ts";

/** `data/worktrees` next to the agents folder, as the runner uses it. */
export const defaultWorktreesDir = (agentsDir: string) =>
  join(corePluginRoot(agentsDir).serverRoot, "data", "worktrees");
