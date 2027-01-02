// Who may see and start the shapes of a plugin: the rules of semantics.md, with
// the real listing of agents, as `start` asks them.
import { describe, expect, it } from "vitest";
import { CoreShapePartsReader } from "../../../src/features/workflows/adapters/out/core/core-shape-parts.reader.ts";
import type { Shape } from "../../../src/features/workflows/domain/model/shape.ts";
import {
  approvalReason,
  changeProblem,
  type ShapeActor,
  seeProblem,
  startProblem,
} from "../../../src/features/workflows/domain/model/shape-access.ts";
import { CheckShapeQuery } from "../../../src/features/workflows/queries/check-shape/check-shape.query.ts";
import { CheckShapeUseCase } from "../../../src/features/workflows/queries/check-shape/check-shape.use-case.ts";
import { entityDeps } from "../../../src/main/deps.ts";
import { rootOf } from "../../features/workflows/plugin-fixture.ts";
import { pluginWorld } from "./support/plugin-shapes.ts";

const agent = (name: string): ShapeActor => ({
  kind: "agent",
  agent: name,
  topTask: "t1",
  project: "p1",
});

function world() {
  const w = pluginWorld();
  w.run();
  const { agents } = entityDeps("agents", [rootOf(w.repo)]);
  const check = new CheckShapeUseCase(
    w.shapes,
    new CoreShapePartsReader(agents.list, agents.listTeams),
  );
  const shape = (name: string) =>
    w.shapes.get(w.held(name)?.id as string) as Shape;
  /** What `start` says of the agents the shape names, from `workspace`. */
  const problems = (name: string, by: string, workspace: string) =>
    check
      .execute(
        new CheckShapeQuery(agent(by), shape(name), workspace, undefined, true),
      )
      .problems.map((p) => p.problem)
      .join(" ");
  return { ...w, shape, problems };
}

describe("who may see and start a plugin's shape", () => {
  it("is seen by every agent, and started where its agents may be used", () => {
    const w = world();
    for (const by of ["audio.dev", "builder"]) {
      const shape = w.shape("audio.one");
      expect(seeProblem(shape, agent(by))).toBeUndefined();
      expect(startProblem(shape, agent(by))).toBeUndefined();
      expect(w.problems("audio.one", by, w.repo)).toBe("");
    }
  });

  it("refuses an agent elsewhere a shape that names the plugin's agents", () => {
    const w = world();

    expect(w.problems("audio.one", "builder", "/tmp")).toMatch(/audio\.dev/);
  });

  it("lets an agent elsewhere run one that names none of them", () => {
    const w = world();

    expect(w.problems("audio.small", "builder", "/tmp")).toBe("");
  });

  it("needs approval for an agent with special powers", () => {
    const w = world();
    const shape = w.shape("audio.small");
    const request = { actor: agent("lead"), nested: [] };

    expect(approvalReason(shape, { ...request, specialPowers: true })).toMatch(
      /needs approval.*made by the plugin `audio`/,
    );
    expect(
      approvalReason(shape, { ...request, specialPowers: false }),
    ).toBeUndefined();
  });

  it("is changed by no agent and not by the human: it is copied", () => {
    const shape = world().shape("audio.one");
    const request = { tainted: false, nested: [] };

    for (const actor of [agent("audio.dev"), { kind: "human" } as const]) {
      expect(changeProblem(shape, { ...request, actor })).toMatch(
        /copy it under another name/,
      );
    }
  });
});
