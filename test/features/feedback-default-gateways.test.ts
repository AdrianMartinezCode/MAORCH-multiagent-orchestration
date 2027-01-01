// Only a started server may reach the `claude` command: the features are built
// with no gateway unless one is given.
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GitWorkspaceGateway } from "../../src/adapters/out/git/git-workspace.gateway.ts";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import type { ReactionReaderGateway } from "../../src/features/feedback/ports/out/reaction-reader.gateway.ts";
import { systemClock } from "../clock.ts";
import { Harness } from "../harness.ts";
import { prolog } from "../prolog.ts";
import { fsProject } from "../support/agents.ts";
import { withTasks } from "../support/tasks.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
  h.writeAgent("writer", []);
});
afterEach(() => {
  h.cleanup();
});

const deps = () => {
  const agentsDir = join(h.root, "agents");
  return {
    ...prolog(agentsDir),
    store: h.store,
    project: fsProject(agentsDir, [], join(h.root, "memory")),
    workspace: new GitWorkspaceGateway(),
    clock: systemClock,
    ids: systemIds,
  };
};

const reactionReader: ReactionReaderGateway = {
  async read() {
    throw new Error("the reader must not be called");
  },
};

describe("feedback's default gateways", () => {
  it("has no reaction read when no reader is given", () => {
    const { features } = withTasks(deps());
    expect(features).toHaveProperty("feedback");
    expect(features.feedback.readReactions).toBeUndefined();
  });

  it("has a reaction read when a reader is given", () => {
    const { features } = withTasks({ ...deps(), reactionReader });
    expect(features).toHaveProperty("feedback");
    expect(features.feedback.readReactions).toBeDefined();
  });
});
