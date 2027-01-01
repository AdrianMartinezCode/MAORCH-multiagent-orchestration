import { describe, expect, it } from "vitest";
import {
  AGENT_ID,
  AGENT_NAME,
} from "../../../src/core/agent/domain/model/agent-id.ts";
import {
  namedInBrokenTeam,
  parseTeam,
} from "../../../src/core/agent/domain/model/team.ts";
import {
  type Catalogue,
  parseRuleAssignments,
  usesClause,
} from "../../../src/core/gate/domain/model/rule-assignments.ts";
import type { AgentNames } from "../../../src/core/plugin/domain/model/plugin-id.ts";
import { readAdaptive } from "../../../src/core/workflow/domain/model/adaptive-settings.ts";
import {
  parseWorkflowFile,
  type Workflow,
} from "../../../src/core/workflow/domain/model/workflow.ts";

const ACCEPTED = [
  "data_gen",
  "Data",
  "dataGen",
  "9lives",
  "_draft",
  "data-gen",
  "-x",
  "builder",
  "audio.dev",
  "my-plugin.data_gen",
  "audio._x",
];
/** A rule refuses what is likely a typo: it cannot see that no agent has the name. */
const REFUSED_IN_RULES = ["Data", "dataGen", "-x"];
const REFUSED = ["", "a.b.c", ".x", "x.", "a b", "a/b", "../x"];

const anyAgent: AgentNames = { resolve: (name) => name, has: () => true };

const only = (id: string): AgentNames => ({
  resolve: (name) => name,
  has: (other) => other === id,
});

describe("AGENT_ID", () => {
  it.each(ACCEPTED)("accepts %j", (name) => {
    expect(AGENT_ID.test(name)).toBe(true);
  });

  it.each(REFUSED)("refuses %j", (name) => {
    expect(AGENT_ID.test(name)).toBe(false);
  });
});

describe("AGENT_NAME", () => {
  it("is one folder name, with no plugin prefix", () => {
    const folder = new RegExp(`^${AGENT_NAME}$`);
    expect(ACCEPTED.filter((n) => !folder.test(n))).toEqual([
      "audio.dev",
      "my-plugin.data_gen",
      "audio._x",
    ]);
  });
});

describe("an accepted agent name", () => {
  it.each(ACCEPTED)("%j is a team's lead", (name) => {
    const data = { name: "Dev", description: "d", lead: name };
    const team = parseTeam(
      "teams/dev",
      { data, body: "" },
      anyAgent,
      new Map(),
    );
    expect(team.lead).toBe(name);
  });

  const catalogue: Catalogue = {
    talk: {
      params: [{ name: "to", type: "agents" }],
      decisions: ["deny"],
      strengths: ["default"],
      means: "m",
    },
  };

  it.each(REFUSED_IN_RULES)("%j is refused in a rule's agents", (name) => {
    const { errors } = parseRuleAssignments(
      [{ talk: { to: [name] } }],
      catalogue,
      "team.md",
    );
    expect(errors).toHaveLength(1);
  });

  it.each(ACCEPTED.filter((n) => !REFUSED_IN_RULES.includes(n)))(
    "%j is written into a rule's agents",
    (name) => {
      const { assignments, errors } = parseRuleAssignments(
        [{ talk: { to: [name] } }],
        catalogue,
        "team.md",
      );
      expect(errors).toEqual([]);
      const atom = /^[a-z][a-z0-9_]*$/.test(name) ? name : `'${name}'`;
      expect(assignments.map(usesClause)).toEqual([`uses(talk([${atom}])).`]);
    },
  );

  it.each(ACCEPTED)("%j is a workflow file's agent", (name) => {
    const data = { name: "step", description: "d", agent: name };
    const file = parseWorkflowFile(
      data,
      "w/step.md",
      "step.md",
      "step",
      [],
      anyAgent,
    );
    expect(file.agent).toBe(name);
  });

  it.each(ACCEPTED)("%j is an adaptive workflow's planner", (name) => {
    const wf: Workflow = {
      name: "w",
      description: "d",
      kind: "adaptive",
      settings: { planner: name },
      body: "",
      dir: "w",
      depth: 0,
      files: [
        {
          name: "step",
          path: "step.md",
          group: "",
          description: "d",
          extra: { when: "always" },
        },
      ],
      subs: [],
    };
    expect(readAdaptive(wf).planner).toBe(name);
  });
});

describe("namedInBrokenTeam", () => {
  const broken = (member: string) =>
    `---\nname: Dev\ndescription: d\nmembers: [${member}\n---\n`;

  it("names an agent whose folder has capitals", () => {
    expect(namedInBrokenTeam(broken("DataGen"), only("DataGen"))).toEqual([
      "DataGen",
    ]);
  });

  it("finds a lowercase agent written with a capital", () => {
    expect(namedInBrokenTeam(broken("Builder"), only("builder"))).toEqual([
      "builder",
    ]);
  });
});
