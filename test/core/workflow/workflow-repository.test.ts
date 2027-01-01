import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FsWorkflowRepository } from "../../../src/adapters/out/definitions/fs-workflow.repository.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import type { Workflow } from "../../../src/core/workflow/domain/model/workflow.ts";
import type { WorkflowRepository } from "../../../src/core/workflow/ports/out/workflow.repository.ts";
import {
  pluginRepo,
  tempDir,
  write,
  writeAgent,
} from "../fakes/definition-folders.ts";
import { InMemoryWorkflowRepository } from "../fakes/in-memory-workflow.repository.ts";

/**
 * Core has the workflow `ship` and a `broken` one; plugin `audio` has `mix`.
 * `ship` and `mix` each have the step `spec` and the sub-workflow `hotfix`.
 */
type World = {
  repo: WorkflowRepository;
  agentsDir: string;
  ship: string;
  mix: string;
  broken: string;
  describeShip(text: string): void;
};

function writeHead(dir: string, name: string, description: string): void {
  write(
    join(dir, "WORKFLOW.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\nUse it.\n`,
  );
}

function writeWorkflow(dir: string, name: string, agent: string): void {
  writeHead(dir, name, `The ${name}.`);
  write(
    join(dir, "spec.md"),
    `---\nname: spec\ndescription: Write the spec.\nagent: ${agent}\norder: 1\n---\nSpec of ${name}.\n`,
  );
  writeHead(join(dir, "hotfix"), "hotfix", "A hotfix.");
}

function fsWorld(): World {
  const root = tempDir("wf-core");
  const agentsDir = join(root, "agents");
  writeAgent(agentsDir, "alpha");
  const ship = join(root, "workflows", "ship");
  writeWorkflow(ship, "ship", "alpha");
  const broken = join(root, "workflows", "broken");
  writeHead(broken, "other", "Misnamed.");
  const plugin = pluginRepo("audio", root);
  writeAgent(join(plugin.definitionsDir, "agents"), "mixer");
  const mix = join(plugin.definitionsDir, "workflows", "mix");
  writeWorkflow(mix, "mix", "mixer");
  return {
    repo: new FsWorkflowRepository(agentsDir, [plugin]),
    agentsDir,
    ship,
    mix,
    broken,
    describeShip: (text) => writeHead(ship, "ship", text),
  };
}

function aWorkflow(name: string, dir: string, agent: string): Workflow {
  const head = { kind: "sequence" as const, settings: {}, body: "Use it." };
  return {
    ...head,
    name,
    description: `The ${name}.`,
    dir,
    depth: 1,
    files: [
      {
        name: "spec",
        path: "spec.md",
        group: "",
        description: "Write the spec.",
        agent,
        order: 1,
        extra: {},
      },
    ],
    subs: [
      {
        ...head,
        name: "hotfix",
        description: "A hotfix.",
        dir: join(dir, "hotfix"),
        depth: 2,
        files: [],
        subs: [],
      },
    ],
  };
}

function memoryWorld(): World {
  const ship = "/r/workflows/ship";
  const mix = "/repo/audio/.agentbus/workflows/mix";
  const broken = "/r/workflows/broken";
  const shipped = aWorkflow("ship", ship, "alpha");
  const entry = (name: string, dir: string) => ({
    name,
    owner: "shared" as const,
    attachedBy: [],
    dir,
  });
  const repo = new InMemoryWorkflowRepository(
    {
      workflows: [
        entry("broken", broken),
        entry("ship", ship),
        entry("audio.mix", mix),
      ],
      errors: [
        {
          file: join(broken, "WORKFLOW.md"),
          message: "broken",
          dir: broken,
        },
      ],
      unresolved: [],
    },
    [shipped, aWorkflow("mix", mix, "audio.mixer")],
    new Map([
      [join(ship, "spec.md"), "Spec of ship."],
      [join(mix, "spec.md"), "Spec of mix."],
    ]),
  );
  return {
    repo,
    agentsDir: "/r/agents",
    ship,
    mix,
    broken,
    describeShip: (description) => repo.put({ ...shipped, description }),
  };
}

describe.each([
  ["fs", fsWorld],
  ["in-memory", memoryWorld],
])("WorkflowRepository (%s)", (_name, world) => {
  it("lists core's and the plugin's workflows", () => {
    const { repo, ship, mix } = world();
    expect(repo.workflows().workflows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "ship", dir: ship }),
        expect.objectContaining({ name: "audio.mix", dir: mix }),
      ]),
    );
  });

  it("reports a broken WORKFLOW.md in errors", () => {
    const { repo, broken } = world();
    expect(repo.workflows().errors.map((e) => e.dir)).toEqual([broken]);
  });

  it("throws on loading a broken workflow", () => {
    const { repo, broken } = world();
    expect(() => repo.workflow(broken)).toThrow(AgentConfigError);
    expect(() => repo.workflowSteps(broken)).toThrow(AgentConfigError);
  });

  it("loads a core workflow and a plugin workflow", () => {
    const { repo, ship, mix } = world();
    expect(repo.workflow(ship)).toMatchObject({
      name: "ship",
      description: "The ship.",
      files: [{ name: "spec", agent: "alpha" }],
    });
    expect(repo.workflow(mix)).toMatchObject({
      name: "mix",
      files: [{ name: "spec", agent: "audio.mixer" }],
    });
  });

  it("gives the root files of a workflow as steps", () => {
    const { repo, ship, mix } = world();
    const step = { id: "spec", order: 1, title: "Write the spec." };
    expect(repo.workflowSteps(ship)).toEqual([{ ...step, agent: "alpha" }]);
    expect(repo.workflowSteps(mix)).toEqual([
      { ...step, agent: "audio.mixer" },
    ]);
  });

  it("finds a sub-workflow by its path", () => {
    const { repo, agentsDir, ship, mix } = world();
    expect(repo.workflowAt(ship, "ship/hotfix", agentsDir)?.name).toBe(
      "hotfix",
    );
    expect(repo.workflowAt(mix, "mix/hotfix", agentsDir)?.name).toBe("hotfix");
    expect(repo.workflowAt(ship, "ship/nope", agentsDir)).toBeUndefined();
  });

  it("reads one file of a workflow without its frontmatter", () => {
    const { repo, ship, mix } = world();
    expect(repo.workflowFile(repo.workflow(ship), "spec.md").trim()).toBe(
      "Spec of ship.",
    );
    expect(repo.workflowFile(repo.workflow(mix), "spec.md").trim()).toBe(
      "Spec of mix.",
    );
  });

  it("throws on a file the router does not list", () => {
    const { repo, ship } = world();
    const wf = repo.workflow(ship);
    expect(() => repo.workflowFile(wf, "../broken/WORKFLOW.md")).toThrow();
  });

  it("sees an edit on the next call", () => {
    const { repo, ship, describeShip } = world();
    expect(repo.workflow(ship).description).toBe("The ship.");
    describeShip("Edited.");
    expect(repo.workflow(ship).description).toBe("Edited.");
    expect(
      repo.workflows().workflows.find((w) => w.name === "ship")?.description,
    ).toBe("Edited.");
  });
});

describe("FsWorkflowRepository", () => {
  it("checks a core workflow's agents against the agentsDir it is given", () => {
    const { repo, ship } = fsWorld();
    const empty = join(tempDir("wf-empty"), "agents");
    expect(() => repo.workflowAt(ship, "ship", empty)).toThrow(
      AgentConfigError,
    );
  });
});
