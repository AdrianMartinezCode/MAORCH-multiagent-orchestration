// What a new task's workspace comes to: the use case over the real git gateway.

import { join } from "node:path";
import { GitWorkspaceGateway } from "../../src/adapters/out/git/git-workspace.gateway.ts";
import type { AgentSpec } from "../../src/core/agent/domain/model/agent-spec.ts";
import { corePluginRoot } from "../../src/core/plugin/domain/model/plugin-root.ts";
import { WorkspaceRefusedError } from "../../src/core/task/domain/errors/workspace-refused.error.ts";
import { ResolveTaskWorkspaceQuery } from "../../src/core/task/queries/resolve-task-workspace/resolve-task-workspace.query.ts";
import { ResolveTaskWorkspaceUseCase } from "../../src/core/task/queries/resolve-task-workspace/resolve-task-workspace.use-case.ts";

export function taskWorkspace(
  root: string,
  spec: AgentSpec,
  requested: string | undefined,
): { workspace?: string } | { error: string } {
  const resolve = new ResolveTaskWorkspaceUseCase(
    { execute: () => spec },
    corePluginRoot(join(root, "agents")),
    new GitWorkspaceGateway(),
  );
  try {
    return resolve.execute(new ResolveTaskWorkspaceQuery(spec.id, requested));
  } catch (err) {
    if (!(err instanceof WorkspaceRefusedError)) throw err;
    return { error: err.message };
  }
}
