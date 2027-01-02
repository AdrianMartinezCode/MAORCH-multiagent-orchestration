import { describe, expect, it } from "vitest";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import {
  agentStep,
  builder,
  by,
  content,
  human,
  places,
  refusal,
  told,
  world,
} from "./support/shape-use-cases.ts";
import { persistent } from "./support/shapes.ts";

const ghost = {
  nodes: [
    { ...agentStep, agent: "ghost" },
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
};

describe("defining a shape", () => {
  it("makes an ephemeral shape of the agent's tree by default", () => {
    const { shapes, define } = world();

    const shape = define.execute(new DefineShapeCommand(by(), content()));

    expect(shape).toMatchObject({
      name: "review-loop",
      lifetime: "ephemeral",
      topTask: "t1",
      scope: "project:p1",
      version: 1,
      status: "active",
      origin: { kind: "agent", id: "builder" },
    });
    expect(shapes.get(shape.id)).toMatchObject({ name: "review-loop" });
  });

  it.each([
    ["an agent's in its project", builder, "project:p1"],
    ["the human's in global", human, "global"],
  ])("makes a persistent shape when asked, %s", (_, actor, scope) => {
    const { define } = world();

    const shape = define.execute(
      new DefineShapeCommand(by(actor), content(), "persistent"),
    );

    expect(shape).toMatchObject({ lifetime: "persistent", scope });
  });

  it("refuses a bad name and blank texts all at once", () => {
    const { define } = world();
    const draft = content({
      name: "Review Loop",
      title: " ",
      description: "",
      when_to_use: "",
    });

    const problems = refusal(() =>
      define.execute(new DefineShapeCommand(by(), draft)),
    );

    expect(places(problems)).toEqual(
      expect.arrayContaining(["name", "title", "description", "when_to_use"]),
    );
  });

  it("tells a bad name together with the problems of the graph", () => {
    const { shapes, define } = world();
    const draft = content({ name: "Bad Name", ...ghost });

    const problems = refusal(() =>
      define.execute(new DefineShapeCommand(by(), draft)),
    );

    expect(places(problems)).toEqual(
      expect.arrayContaining(["name", "node a"]),
    );
    expect(shapes.list()).toEqual([]);
  });

  it("tells a bad name together with an unknown field", () => {
    const { define } = world();
    const draft = content({ name: "Bad Name", colour: "red" });

    const problems = refusal(() =>
      define.execute(new DefineShapeCommand(by(), draft)),
    );

    expect(places(problems)).toContain("name");
    expect(told(problems)).toContain("colour");
  });

  it("refuses a name taken in the scope", () => {
    const { define } = world();
    const command = new DefineShapeCommand(by(), content(), "persistent");
    define.execute(command);

    const problems = refusal(() => define.execute(command));

    expect(places(problems)).toContain("name");
  });

  it.each([
    ["a tainted thread", by(builder, true), undefined, /tainted/i],
    ["another scope", by(), "global" as const, /own project/],
  ])("refuses an agent's persistent shape from %s", (_, who, scope, why) => {
    const { shapes, define } = world();

    const problems = refusal(() =>
      define.execute(
        new DefineShapeCommand(who, content(), "persistent", scope),
      ),
    );

    expect(told(problems)).toMatch(why);
    expect(shapes.list()).toEqual([]);
  });

  it("refuses an agent's persistent shape named like a wider one", () => {
    const { shapes, define } = world();
    shapes.add(persistent());

    const problems = refusal(() =>
      define.execute(new DefineShapeCommand(by(), content(), "persistent")),
    );

    expect(told(problems)).toMatch(/wider scope/);
  });
});
