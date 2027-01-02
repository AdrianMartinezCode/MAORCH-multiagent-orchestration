// Who is offered the `workflow` tool by the server as it starts, without
// `--workflow-tool`, over this repo's agents.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { GateInput } from "../../../src/core/gate/domain/model/gate-input.ts";
import type { GateResult } from "../../../src/core/gate/domain/model/gate-result.ts";
import {
  barredFromWorkflows,
  workflowAudience,
} from "../../../src/main/stack-services.ts";
import { prolog } from "../../prolog.ts";
import { fsProject, projectDeps } from "../../support/agents.ts";

const agentsDir = join(import.meta.dirname, "..", "..", "..", "agents");
const { agents } = projectDeps(fsProject(agentsDir));
const ids = readdirSync(agentsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const shownTo = (named?: readonly string[], barred?: ReadonlySet<string>) => {
  const audience = workflowAudience(named, agents, barred);
  return ids.filter((id) => audience("workflow", id));
};

it("offers it, without the option, to all who may hand on work or have a shape recommended", async () => {
  const { gate } = prolog(agentsDir);
  const barred = await barredFromWorkflows(gate, agents);
  expect([...barred].sort()).toEqual([
    // No shape recommended, and their rules hand no task on.
    "data-curator",
    "data-generator",
    // The judges are refused even a `list`.
    "eval-judge",
    "eval-labeller",
    "ml-engineer",
    "model-evaluator",
    "researcher",
    "ui-designer",
    "ux-evaluator",
  ]);
  expect(shownTo(undefined, barred)).toEqual(
    ids.filter((id) => !barred.has(id)),
  );
}, 60_000);

it("is narrowed by the option, to nobody when it names nobody", () => {
  expect(shownTo([])).toEqual([]);
  expect(shownTo(["lead"])).toEqual(["lead"]);
  expect(workflowAudience(undefined, agents)("read_workflow", "lead")).toBe(
    false,
  );
});

it("is not shown to an agent whose rules refuse it", async () => {
  const barred = await barredFromWorkflows(
    {
      decide: async ({ agent, action }: GateInput) =>
        ({
          decision:
            agent === "lead" && action.kind !== "create_task"
              ? "deny"
              : "allow",
        }) as GateResult,
    },
    agents,
  );
  expect([...barred]).toEqual(["lead"]);
  expect(shownTo(["lead", "ops"], barred)).toEqual(["ops"]);
});
