// The real workspace, capability and grant-key adapters, as main/ builds them,
// for the tests that give core its ports. Spread into the deps of a runner, a
// task service or a chain context.
import { McpCapabilityGateway } from "../src/adapters/out/capabilities/session.ts";
import { GitWorkspaceGateway } from "../src/adapters/out/git/git-workspace.gateway.ts";
import { actionKey } from "../src/adapters/out/swipl/facts.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";

export const hostPorts = {
  workspace: new GitWorkspaceGateway(),
  capabilities: new McpCapabilityGateway(),
  actionKey,
  ids: systemIds,
};
