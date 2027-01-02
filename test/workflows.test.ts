// Workflows (ADR 0108): folders of markdown of any shape, a router built from
// frontmatter on every read, attached to agents and teams by name.

import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsAgentFolderReader as Agent } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { loadTeams } from "../src/adapters/out/definitions/teams.ts";
import {
  loadWorkflow,
  readWorkflowFile,
  resolveWorkflow,
} from "../src/adapters/out/definitions/workflows.ts";
import { agentFacts } from "../src/adapters/out/swipl/facts.ts";
import type { AgentSpec } from "../src/core/agent/domain/model/agent-spec.ts";
import { systemMessage } from "../src/core/engine/turn-context.ts";
import { AgentConfigError } from "../src/core/shared/agent-config.error.ts";
import { renderRouter } from "../src/core/workflow/domain/model/workflow-router.ts";
import { ReadWorkflowQuery } from "../src/core/workflow/queries/read-workflow/read-workflow.query.ts";
import type { FeatureAction } from "../src/features/types.ts";
import { main } from "../src/main/cli-main.ts";
import { Harness, lastToolResult, text, toolCall } from "./harness.ts";
import { prolog } from "./prolog.ts";
import { fsProject, projectDeps } from "./support/agents.ts";

const FIXTURES = join(import.meta.dirname, "fixtures", "workflows");
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "workflows-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(path: string, content: string): string {
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, content);
  return file;
}

/** `workflows/<name>/WORKFLOW.md` under `base` (a path below root). */
function wf(base: string, name: string, extra = ""): string {
  put(
    `${base}/${name}/WORKFLOW.md`,
    `---\nname: ${name}\ndescription: ${name} workflow\n---\nBody of ${name}.\n`,
  );
  return join(root, base, name);
}

function md(path: string, front: string): void {
  put(path, `---\n${front}\n---\nBody.\n`);
}

function agent(id: string, front = ""): void {
  put(
    `agents/${id}/agent.md`,
    `---\nrunner: native\nmodel: fake\n${front}---\nYou are ${id}.\n`,
  );
}

function team(id: string, lead: string, members: string[], front = ""): void {
  put(
    `teams/${id}/team.md`,
    `---\nname: Team ${id}\ndescription: Does things\nlead: ${lead}\nmembers: [${members.join(", ")}]\n${front}---\nCharter.\n`,
  );
}

const load = (dir: string, agents?: string) => loadWorkflow(dir, 1, agents);

/** A read_workflow action as the gate gets it: a feature action (ADR 0135). */
const readAction = (workflow: string) =>
  ({ kind: "read_workflow", workflow }) as unknown as FeatureAction;

function error(fn: () => unknown): AgentConfigError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AgentConfigError);
    return e as AgentConfigError;
  }
  throw new Error("expected an AgentConfigError");
}

describe("router", () => {
  it("lists a protocol-only workflow's files under their folder", () => {
    const router = renderRouter(load(join(FIXTURES, "oncall")), "oncall");
    const lines = router.split("\n");
    expect(lines).toContain("## checks");
    expect(lines.indexOf("- checks/cpu.md — CPU is pegged.")).toBe(
      lines.indexOf("## checks") + 1,
    );
    expect(lines[lines.indexOf("## checks") + 2]).toBe(
      "- checks/disk.md — Disk is full.",
    );
    expect(router).not.toContain("## Files");
    expect(router).not.toContain("## Sub-workflows");
  });

  it("renders the sequence: root files by order, a group, one line per sub-workflow", () => {
    expect(renderRouter(load(join(FIXTURES, "seq")), "seq")).toBe(
      [
        "# Workflow seq",
        "",
        "Run these in order.",
        "",
        "## Files",
        "- spec.md — Write the spec. Agent: architect. Gate: human. Next: build.",
        "- build.md — Build it. Agent: builder. Next: review.",
        "- review.md — Review the branch. Agent: reviewer. Next: fix, finish.",
        "- fix.md — Fix the findings. Agent: builder. Next: finish.",
        "- finish.md — Report.",
        "- notes.md — Loose notes.",
        "",
        "## protocols",
        "- protocols/retry.md — Retry once.",
        "",
        "## Sub-workflows",
        '- hotfix — Fast path for urgent fixes. Read with read_workflow("seq/hotfix").',
        "",
        'Read a file with read_workflow("seq", "<path>").',
      ].join("\n"),
    );
  });

  it("shows a new file and a new sub-workflow with no other edit", () => {
    const copy = join(root, "seq");
    cpSync(join(FIXTURES, "seq"), copy, { recursive: true });
    const before = renderRouter(load(copy), "seq");
    md("seq/extra.md", "name: extra\ndescription: Added later");
    wf("seq", "emergency");
    const after = renderRouter(load(copy), "seq");
    expect(before).not.toContain("extra");
    expect(after).toContain("- extra.md — Added later.");
    expect(after).toContain(
      '- emergency — emergency workflow. Read with read_workflow("seq/emergency").',
    );
  });

  it("reads the router of a sub-workflow with its own address", () => {
    const sub = load(join(FIXTURES, "seq", "hotfix"));
    const router = renderRouter(sub, "seq/hotfix");
    expect(router).toContain("- patch.md — Patch directly.");
    expect(router).toContain('read_workflow("seq/hotfix", "<path>")');
  });
});

describe("load errors", () => {
  const broken = (front: string, name = "x") => {
    wf("workflows", "x");
    md(`workflows/x/${name}.md`, front);
    return error(() => load(join(root, "workflows", "x")));
  };

  it.each([
    ["missing description", "name: a", "description"],
    ["name that is not the file name", "name: b\ndescription: d", "name"],
    ["unknown key", "name: a\ndescription: d\nsteps: []", "steps"],
    [
      "multi-line description",
      'name: a\ndescription: "one\\ntwo"',
      "description",
    ],
    ["gate: robot", "name: a\ndescription: d\ngate: robot", "gate"],
    ["non-integer order", "name: a\ndescription: d\norder: first", "order"],
    ["next naming nothing", "name: a\ndescription: d\nnext: [missing]", "next"],
  ])("%s names the file and the field", (_label, front, field) => {
    const e = broken(front, "a");
    expect(e.file).toBe(join(root, "workflows", "x", "a.md"));
    expect(e.message).toContain(`"${field}"`);
  });

  it("rejects a name used twice in a level, in a group too", () => {
    wf("workflows", "x");
    md("workflows/x/a.md", "name: a\ndescription: d");
    md("workflows/x/g/a.md", "name: a\ndescription: d");
    const e = error(() => load(join(root, "workflows", "x")));
    expect(e.field).toBe("name");
  });

  it("rejects a WORKFLOW.md whose name is not its folder", () => {
    put("workflows/x/WORKFLOW.md", "---\nname: y\ndescription: d\n---\n");
    expect(error(() => load(join(root, "workflows", "x"))).field).toBe("name");
  });

  it("rejects an agent that is not in agents/, but not a team non-member", () => {
    agent("real");
    wf("workflows", "x");
    md("workflows/x/a.md", "name: a\ndescription: d\nagent: nobody");
    const e = error(() =>
      load(join(root, "workflows", "x"), join(root, "agents")),
    );
    expect(e.field).toBe("agent");
    md("workflows/x/a.md", "name: a\ndescription: d\nagent: real");
    expect(() =>
      load(join(root, "workflows", "x"), join(root, "agents")),
    ).not.toThrow();
  });

  it("rejects sub-workflows nested four deep, naming the depth", () => {
    wf("workflows", "x");
    wf("workflows/x", "b");
    wf("workflows/x/b", "c");
    wf("workflows/x/b/c", "d");
    const e = error(() => load(join(root, "workflows", "x")));
    expect(e.field).toBe("depth");
    // Three deep is fine.
    rmSync(join(root, "workflows", "x", "b", "c", "d"), { recursive: true });
    expect(() => load(join(root, "workflows", "x"))).not.toThrow();
  });
});

describe("lookup", () => {
  it("prefers the owner's folder, falls back to shared, else fails naming the workflow", () => {
    agent("t1");
    team("t", "t1", []);
    wf("workflows", "same");
    wf("teams/t/workflows", "same");
    const owner = { kind: "team", id: "t" } as const;
    expect(resolveWorkflow(root, [owner], "same")).toEqual({
      dir: join(root, "teams", "t", "workflows", "same"),
      owner: "team",
    });
    wf("workflows", "only-shared");
    expect(resolveWorkflow(root, [owner], "only-shared").owner).toBe("shared");
    const e = error(() => resolveWorkflow(root, [owner], "nope"));
    expect(e.message).toContain("workflow");
    expect(e.message).toContain("nope");
  });

  it("tries the owners in order, then shared", () => {
    const owners = [
      { kind: "agent", id: "a" },
      { kind: "team", id: "t" },
    ] as const;
    const agentDir = wf("agents/a/workflows", "x");
    const teamDir = wf("teams/t/workflows", "x");
    const sharedDir = wf("workflows", "x");
    const at = () => resolveWorkflow(root, [...owners], "x");
    expect(at()).toEqual({ dir: agentDir, owner: "agent" });
    rmSync(agentDir, { recursive: true });
    expect(at()).toEqual({ dir: teamDir, owner: "team" });
    rmSync(teamDir, { recursive: true });
    expect(at()).toEqual({ dir: sharedDir, owner: "shared" });
    rmSync(sharedDir, { recursive: true });
    expect(error(at).message).toContain('"x"');
  });
});

describe("agent names look in the team's folder", () => {
  const dirOf = (id: string) =>
    new Agent({ dir: join(root, "agents", id) })
      .load()
      .workflows?.find((w) => w.name === "x");

  beforeEach(() => {
    agent("a", "workflows: [x]\n");
    agent("b");
    team("t", "a", ["b"], "workflows: [x]\n");
    wf("teams/t/workflows", "x");
  });

  it("uses the team's folder for a name in both lists", () => {
    expect(dirOf("a")).toMatchObject({
      dir: join(root, "teams", "t", "workflows", "x"),
      owner: "team",
    });
  });

  it("prefers the team's folder to the shared one", () => {
    wf("workflows", "x");
    expect(dirOf("a")).toMatchObject({
      dir: join(root, "teams", "t", "workflows", "x"),
      owner: "team",
    });
  });

  it("prefers the agent's folder to the team's, and members get the team's", () => {
    wf("workflows", "x");
    wf("agents/a/workflows", "x");
    expect(dirOf("a")).toMatchObject({
      dir: join(root, "agents", "a", "workflows", "x"),
      owner: "agent",
    });
    expect(dirOf("b")).toMatchObject({
      dir: join(root, "teams", "t", "workflows", "x"),
      owner: "team",
    });
  });
});

describe("attaching", () => {
  beforeEach(() => {
    wf("workflows", "x");
    wf("workflows", "y");
    agent("a", "workflows: [x]\n");
    agent("b");
  });

  const spec = (id: string) =>
    new Agent({ dir: join(root, "agents", id) }).load();

  it("lists the agent's and the team's workflows for the lead, only its own for a member", () => {
    team("t", "a", ["b"], "workflows: [y]\n");
    const lead = spec("a");
    const block = lead.workflowContext ?? "";
    expect(block.match(/## Workflows/g)).toHaveLength(1);
    expect(block).toContain("- `x`: x workflow");
    expect(block).toContain("- `y`: y workflow");
    expect(block).toContain("read_workflow(name)");
    expect(lead.workflows?.map((w) => w.name)).toEqual(["x", "y"]);
    // The loader still makes the block; no prompt holds it since the switch.
    expect(systemMessage(lead)).not.toContain("## Workflows");

    team("t", "b", ["a"], "workflows: [y]\n");
    const member = spec("a");
    const memberBlock = member.workflowContext ?? "";
    expect(memberBlock).toContain("- `x`: x workflow");
    expect(memberBlock).not.toContain("- `y`");
    expect(member.workflows?.map((w) => w.name)).toEqual(["x", "y"]);
    // b leads and reads y, a does not list it.
    expect(spec("b").workflowContext).toContain("- `y`: y workflow");
  });

  it("has no Workflows block without workflows", () => {
    expect(spec("b").workflowContext).toBeUndefined();
  });

  it("fails only the agent whose workflow is broken", () => {
    wf("workflows", "bad");
    put("workflows/bad/WORKFLOW.md", "---\nname: bad\n---\nNo description.\n");
    agent("c", "workflows: [bad]\n");
    expect(() => spec("c")).toThrow(AgentConfigError);
    expect(() => spec("a")).not.toThrow();
  });

  it("loads an agent that names a shape without a folder, and gives it no folder", () => {
    agent("c", "workflows: [quick-change]\n");
    team("t", "a", ["b"], "workflows: [y, verify-shape]\n");
    expect(spec("c").workflows).toStrictEqual([
      {
        name: "quick-change",
        description: "",
        owner: "agent",
        inPrompt: true,
      },
    ]);
    expect(spec("c").workflowContext).toBeUndefined();
    expect(spec("b").workflows?.find((w) => w.name === "verify-shape")).toEqual(
      {
        name: "verify-shape",
        description: "",
        owner: "team",
        inPrompt: false,
      },
    );
    const facts = agentFacts([spec("c")]).map((f) => f.name);
    expect(facts).not.toContain("own_workflow");
  });

  it("rejects a bad name in agent.md and team.md", () => {
    agent("d", "workflows: [Bad_Name]\n");
    expect(error(() => spec("d")).field).toBe("workflows");
    team("t", "a", ["b"], "workflows: [Bad_Name]\n");
    const [bad] = loadTeams(join(root, "agents")).errors;
    expect(bad?.field).toBe("workflows");
  });
});

describe("readWorkflowFile", () => {
  it("returns the body without frontmatter and refuses anything else, reading nothing", () => {
    const seq = load(join(FIXTURES, "seq"));
    expect(readWorkflowFile(seq, "spec.md")).toBe("Spec body line.");
    expect(readWorkflowFile(seq, "protocols/retry.md")).toBe("Retry body.");
    for (const bad of [
      "../agents/ops/agent.md",
      "/etc/passwd.md",
      "spec.txt",
      "hotfix/patch.md",
      "WORKFLOW.md",
      "protocols/../spec.md",
    ]) {
      expect(() => readWorkflowFile(seq, bad), bad).toThrow();
    }
  });

  it("cuts a body over 64 KB with a note", () => {
    wf("workflows", "big");
    put(
      "workflows/big/long.md",
      `---\nname: long\ndescription: d\n---\n${"a".repeat(70_000)}\n`,
    );
    const body = readWorkflowFile(
      load(join(root, "workflows", "big")),
      "long.md",
    );
    expect(body.length).toBeLessThan(66_000);
    expect(body).toContain("[cut:");
  });
});

describe("gate", () => {
  it("lets the team's lead and members read, not an agent outside it", async () => {
    for (const id of ["lead", "builder", "ops"]) agent(id);
    const dir = wf("workflows", "dev-change");
    wf("workflows/dev-change", "hotfix");
    md("workflows/dev-change/spec.md", "name: spec\ndescription: d");
    team("dev", "lead", ["builder"], "workflows: [dev-change]\n");
    const agents = join(root, "agents");
    const { gate } = prolog(agents);
    const read = async (id: string, workflow: string) =>
      (
        await gate.decide({
          agent: id,
          action: readAction(workflow),
          spec: new Agent({ dir: join(agents, id) }).load(),
        })
      ).decision;
    expect(dir).toContain("dev-change");
    for (const who of ["lead", "builder"]) {
      expect(await read(who, "dev-change")).toBe("allow");
      expect(await read(who, "dev-change/hotfix")).toBe("allow");
      expect(await read(who, "other")).toBe("deny");
    }
    expect(await read("ops", "dev-change")).toBe("deny");
    expect(await read("ops", "dev-change/hotfix")).toBe("deny");
  });

  describe("a sub-workflow added after the load", () => {
    const setup = () => {
      for (const id of ["lead", "ops"]) agent(id);
      wf("workflows", "dev-change");
      team("dev", "lead", [], "workflows: [dev-change]\n");
      const agents = join(root, "agents");
      const { gate } = prolog(agents);
      const spec = new Agent({ dir: join(agents, "lead") }).load();
      const read = async (workflow: string, who = "lead") =>
        (
          await gate.decide({
            agent: who,
            action: readAction(workflow),
            spec:
              who === "lead"
                ? spec
                : new Agent({ dir: join(agents, who) }).load(),
          })
        ).decision;
      const tool = (workflow: string) =>
        projectDeps(fsProject(agents)).readWorkflow.execute(
          new ReadWorkflowQuery(spec.workflows, workflow),
        );
      return { read, tool };
    };

    it("is readable with no reload", async () => {
      const { read, tool } = setup();
      wf("workflows/dev-change", "emergency");
      expect(await read("dev-change/emergency")).toBe("allow");
      expect(tool("dev-change/emergency")).toContain("# Workflow emergency");
      expect(tool("dev-change")).toContain("emergency");
    });

    it("is allowed when missing, and the tool says so; other roots and agents stay denied", async () => {
      const { read, tool } = setup();
      wf("workflows/dev-change", "emergency");
      expect(await read("dev-change/nope")).toBe("allow");
      // The tool writes this as "error: ...".
      expect(() => tool("dev-change/nope")).toThrow(
        "no workflow 'dev-change/nope'",
      );
      expect(await read("other/x")).toBe("deny");
      expect(await read("dev-change/emergency", "ops")).toBe("deny");
    });
  });
});

describe("an agents folder not named agents (--agents ./crew)", () => {
  it("gives the agent its team and workflows, and read_workflow checks agent: against that folder", () => {
    put(
      "crew/lead/agent.md",
      "---\nrunner: native\nmodel: fake\n---\nYou are lead.\n",
    );
    put(
      "teams/dev/team.md",
      "---\nname: Team dev\ndescription: Does things\nlead: lead\nmembers: []\nworkflows: [flow]\n---\nCharter.\n",
    );
    wf("workflows", "flow");
    const defs = fsProject(join(root, "crew"));
    const spec = defs.agents.find("lead");
    expect(spec?.team).toBe("dev");
    expect(spec?.teamRole).toBe("lead");
    expect(spec?.workflows?.map((w) => w.name)).toEqual(["flow"]);
    // Added after the load, as in the sub-workflow tests above.
    md("workflows/flow/a.md", "name: a\ndescription: d\nagent: lead");
    expect(
      projectDeps(defs).readWorkflow.execute(
        new ReadWorkflowQuery((spec as AgentSpec).workflows, "flow"),
      ),
    ).toContain("Agent: lead");
  });
});

describe("the old workflow tools in a native turn", () => {
  it("are offered to nobody, write no block, and answer a call with what to use", async () => {
    const h = new Harness();
    try {
      cpSync(join(FIXTURES, "oncall"), join(h.root, "workflows", "oncall"), {
        recursive: true,
      });
      const calls: [string, Record<string, unknown>][] = [
        ["read_workflow", { workflow: "oncall" }],
        ["get_plan", { workflow: "oncall" }],
        // A call the gate would refuse, and one that does not parse.
        ["set_plan", { workflow: "nope" }],
        ["update_plan", {}],
      ];
      const seen: string[] = [];
      const listed: string[] = [];
      let prompt = "";
      const { runner, outcomes } = h.setup({
        planner: (req) => {
          const last = lastToolResult(req.messages);
          if (last) seen.push(last);
          listed.push(...req.tools.map((t) => t.name));
          prompt = JSON.stringify(req.messages);
          const next = calls[seen.length];
          return next ? [toolCall(next[0], next[1])] : [text("ok")];
        },
      });
      writeFileSync(
        join(h.root, "agents", "planner", "agent.md"),
        "---\nmodel: planner-model\ncan_message: []\nworkflows: [oncall]\n---\nYou are planner.\n",
      );
      h.fromHuman("planner", "go");
      await runner.runUntilIdle();
      expect(outcomes.map((o) => o.status)).toEqual(["done"]);
      for (const [name] of calls) expect(listed).not.toContain(name);
      expect(prompt).not.toContain("## Workflows");
      const plan =
        "An old plan can be read with `pnpm cli plan <task>`, which the human runs.";
      expect(seen).toEqual([
        'error: `read_workflow` is gone: workflows are shapes now. Use the tool `workflow`: `action: "list"` shows them and `action: "get"` reads one.',
        `error: \`get_plan\` is gone: a run is read with the tool \`workflow\`, \`action: "status"\`. ${plan}`,
        `error: \`set_plan\` is gone: store a graph with the tool \`workflow\`, \`action: "define"\`, which \`action: "start"\` runs. ${plan}`,
        `error: \`update_plan\` is gone: change a run with the tool \`workflow\`, \`action: "revise"\`, as the server records its progress itself. ${plan}`,
      ]);
    } finally {
      h.cleanup();
    }
  });
});

describe("cli workflows", () => {
  const cli = async (...args: string[]) => {
    const out: string[] = [];
    const code = await main(
      [
        ...args,
        "--db",
        join(root, "data", "agents.db"),
        "--agents",
        join(root, "agents"),
      ],
      { out: (l) => out.push(l), err: () => {} },
    );
    return { code, out };
  };

  it("--json lists owner, attached-by and errors", async () => {
    // `quick-change` is a default shape: no folder, and no warning.
    agent("a", "workflows: [mine, ghost, quick-change]\n");
    agent("b");
    team("t", "b", [], "workflows: [shared-one]\n");
    wf("workflows", "shared-one");
    wf("agents/a/workflows", "mine");
    wf("workflows", "broken");
    md("workflows/broken/bad.md", "name: wrong\ndescription: d");
    const { code, out } = await cli("workflows", "--json");
    expect(code).toBe(0);
    const parsed = JSON.parse(out.join("\n")) as {
      workflows: {
        name: string;
        owner: string;
        attachedBy: string[];
        description?: string;
      }[];
      errors: { file: string; message: string }[];
      unresolved: { by: string; name: string }[];
    };
    const by = (n: string) => parsed.workflows.find((w) => w.name === n);
    expect(by("shared-one")).toMatchObject({
      owner: "shared",
      attachedBy: ["team:t"],
    });
    expect(by("mine")).toMatchObject({
      owner: "agent",
      attachedBy: ["agent:a"],
    });
    expect(by("broken")?.attachedBy).toEqual([]);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]?.file.endsWith("bad.md")).toBe(true);
    expect(parsed.unresolved).toEqual([{ by: "agent:a", name: "ghost" }]);
  });

  it("attaches an agent's name through its team's folder", async () => {
    agent("a", "workflows: [x]\n");
    team("t", "a", [], "workflows: [x]\n");
    wf("teams/t/workflows", "x");
    const { out } = await cli("workflows", "--json");
    const parsed = JSON.parse(out.join("\n")) as {
      workflows: { name: string; owner: string; attachedBy: string[] }[];
      unresolved: unknown[];
    };
    expect(parsed.workflows).toEqual([
      expect.objectContaining({
        name: "x",
        owner: "team",
        attachedBy: ["agent:a", "team:t"],
      }),
    ]);
    expect(parsed.unresolved).toEqual([]);
  });

  it("lists adaptive-change, bug-hunt (team bughunt), dev-change,eval-investigate and eval-review (team evals), onboard-repo (team onboarding) and verify-change (shared, team dev) and server-health (agent ops), with no errors, in this repo", async () => {
    const out: string[] = [];
    const code = await main(
      [
        "workflows",
        "--json",
        "--db",
        join(root, "agents.db"),
        "--agents",
        join(import.meta.dirname, "..", "agents"),
      ],
      { out: (l) => out.push(l), err: () => {} },
    );
    expect(code).toBe(0);
    const parsed = JSON.parse(out.join("\n")) as {
      workflows: { name: string; owner: string; attachedBy: string[] }[];
      errors: unknown[];
      unresolved: unknown[];
    };
    expect(parsed.workflows).toEqual([
      expect.objectContaining({
        name: "adaptive-change",
        owner: "shared",
        // No team names it since the switch; its folder stays until 7f.
        attachedBy: [],
      }),
      expect.objectContaining({
        name: "bug-hunt",
        owner: "shared",
        attachedBy: ["team:bughunt"],
      }),
      expect.objectContaining({
        name: "dev-change",
        owner: "shared",
        attachedBy: ["team:dev"],
      }),
      expect.objectContaining({
        name: "eval-investigate",
        owner: "shared",
        attachedBy: ["agent:eval-lead", "team:evals"],
      }),
      expect.objectContaining({
        name: "eval-review",
        owner: "shared",
        attachedBy: ["agent:eval-lead", "team:evals"],
      }),
      expect.objectContaining({
        name: "onboard-repo",
        owner: "shared",
        attachedBy: ["team:onboarding"],
      }),
      expect.objectContaining({
        name: "verify-change",
        owner: "shared",
        attachedBy: ["team:dev"],
      }),
      expect.objectContaining({
        name: "server-health",
        owner: "agent",
        ownerId: "ops",
        attachedBy: ["agent:ops"],
      }),
    ]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.unresolved).toEqual([]);
  });

  it("names a kind other than sequence next to the name in text output, in this repo", async () => {
    const out: string[] = [];
    const code = await main(
      [
        "workflows",
        "--db",
        join(root, "agents.db"),
        "--agents",
        join(import.meta.dirname, "..", "agents"),
      ],
      { out: (l) => out.push(l), err: () => {} },
    );
    expect(code).toBe(0);
    expect(out).toContain("adaptive-change (adaptive)  (shared)");
    expect(out).toContain("verify-change (verification loop)  (shared)");
    expect(out).toContain("dev-change  (shared)");
    expect(out).toContain("server-health  (agent ops)");
  });

  it("prints sequence and broken workflows with no kind label", async () => {
    agent("a", "workflows: [plain]\n");
    wf("workflows", "plain");
    wf("workflows", "broken");
    md("workflows/broken/bad.md", "name: wrong\ndescription: d");
    const { code, out } = await cli("workflows");
    expect(code).toBe(0);
    expect(out[0]).toBe("broken  (shared)");
    expect(out[1]).toMatch(/^ {2}attached by: none$/);
    expect(out).toContain("plain  (shared)");
    expect(out).toContain("  plain workflow");
    expect(out).toContain("  0 files, 0 sub-workflows");
    expect(out).toContain("  attached by: agent:a");
  });

  it("prints none without workflows", async () => {
    agent("a");
    expect((await cli("workflows")).out).toEqual(["workflows: none"]);
  });
});
