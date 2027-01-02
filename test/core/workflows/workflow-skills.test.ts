// The skills of workflows say what is true: their graphs pass the check with the
// real agents, their wrong graphs get the problems that they quote, and the
// format names the fields of the schema and no other.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OBJECTS } from "../../../src/features/workflows/adapters/out/json/shape-json-schema.ts";
import { ZodShapeJsonGateway } from "../../../src/features/workflows/adapters/out/json/zod-shape-json.gateway.ts";
import { checkGraph } from "../../../src/features/workflows/domain/model/graph-check.ts";

const root = join(import.meta.dirname, "../../..");
const folders = (path: string) =>
  readdirSync(join(root, path), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);

const parts = {
  agents: folders("agents").filter((id) =>
    existsSync(join(root, "agents", id, "agent.md")),
  ),
  teams: folders("teams"),
  shapes: {},
};

const skill = (path: string): string =>
  readFileSync(join(root, "shared/skills", path), "utf8");

const DEFINING = [
  "SKILL.md",
  "format.md",
  "examples.md",
  "mistakes.md",
].map((file) => `defining-workflow-shapes/${file}`);

/** The fenced blocks of a file, with the words after the fence. */
const blocks = (text: string) =>
  [...text.matchAll(/^```(.*)\n([\s\S]*?)^```$/gm)].map(([, info, body]) => ({
    info: (info as string).trim(),
    body: body as string,
  }));

/** The problems of a graph, as `check` answers them. */
function problems(json: Record<string, unknown>): string[] {
  const named = {
    name: "a-graph",
    title: "A graph",
    description: "A graph.",
    when_to_use: "Never.",
    not_for: "Anything.",
  };
  const read = new ZodShapeJsonGateway().read({ ...named, ...json });
  const found =
    "draft" in read ? checkGraph(read.draft.graph, parts) : read.problems;
  return found.map(({ at, problem }) => `${at}: ${problem}`);
}

describe.each(DEFINING)("%s", (file) => {
  const text = skill(file);
  const all = blocks(text);

  it("has only JSON that parses", () => {
    for (const { info, body } of all) {
      if (info.startsWith("json")) expect(() => JSON.parse(body)).not.toThrow();
    }
  });

  it("has only whole graphs that pass the check", () => {
    for (const { info, body } of all) {
      const json = info === "json" ? JSON.parse(body) : {};
      if ("nodes" in json) expect(problems(json), json.name).toEqual([]);
    }
  });

  it("quotes what the check says of each wrong graph", () => {
    for (const [i, { info, body }] of all.entries()) {
      if (info !== "json wrong") continue;
      const quoted = all[i + 1];
      expect(quoted?.info).toBe("text");
      const found = problems(JSON.parse(body));
      for (const line of quoted?.body.trim().split("\n") ?? []) {
        expect.soft(found).toContain(line);
      }
    }
  });
});

describe("the defining skill", () => {
  const main = skill("defining-workflow-shapes/SKILL.md");

  it("is short and says when to load it", () => {
    expect(main.split("\n").length).toBeLessThanOrEqual(150);
    expect(main).toMatch(
      /^---\nname: defining-workflow-shapes\ndescription: .+\n---\n/,
    );
  });

  it("has three whole graphs", () => {
    const whole = blocks(skill("defining-workflow-shapes/examples.md")).filter(
      (b) => b.info === "json" && b.body.includes('"nodes"'),
    );
    expect(whole).toHaveLength(3);
  });

  it("names every field of each object of the format, and no other", () => {
    // A heading names the objects of the schema that its table describes.
    const sections = skill("defining-workflow-shapes/format.md")
      .split(/^### /m)
      .slice(1);
    const seen: string[] = [];
    for (const section of sections) {
      const names = (section.split("\n")[0] as string).split(" / ");
      seen.push(...names);
      const fields = [...section.matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1]);
      const wanted = names.flatMap((name) => OBJECTS.get(name) ?? ["?"]);
      expect(new Set(fields), names.join()).toEqual(new Set(wanted));
    }
    expect(seen.sort()).toEqual([...OBJECTS.keys()].sort());
  });
});
