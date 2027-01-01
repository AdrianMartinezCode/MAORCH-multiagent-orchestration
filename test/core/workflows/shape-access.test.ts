import { describe, expect, it } from "vitest";
import type {
  Shape,
  ShapeScope,
} from "../../../src/features/workflows/domain/model/shape.ts";
import {
  approvalReason,
  persistProblem,
  type ShapeActor,
  seeProblem,
  startProblem,
} from "../../../src/features/workflows/domain/model/shape-access.ts";
import { ephemeral, persistent } from "./support/shapes.ts";

const human: ShapeActor = { kind: "human" };
const builder: ShapeActor = {
  kind: "agent",
  agent: "builder",
  topTask: "t1",
  project: "p1",
};
const elsewhere: ShapeActor = { ...builder, topTask: "t2", project: "p2" };
const noProject: ShapeActor = { ...builder, project: null };

const yes = undefined;
const no = expect.any(String);

describe("seeProblem", () => {
  it.each<[string, Shape]>([
    ["an expired ephemeral shape", ephemeral({ status: "expired" })],
    ["an archived shape", persistent({ status: "archived" })],
    ["a project's shape", persistent({ scope: "project:p9" })],
  ])("shows a human %s", (_name, shape) => {
    expect(seeProblem(shape, human)).toBe(yes);
  });

  it.each<[string, Shape, ShapeActor, unknown]>([
    ["shows an ephemeral shape to its tree", ephemeral(), builder, yes],
    ["hides it from another tree", ephemeral(), elsewhere, no],
    ["hides an expired one", ephemeral({ status: "expired" }), builder, no],
    ["shows a global shape", persistent(), elsewhere, yes],
    ["shows a draft", persistent({ status: "draft" }), builder, yes],
    ["hides an archived", persistent({ status: "archived" }), builder, no],
    ["shows a plugin's", persistent({ scope: "plugin:x" }), noProject, yes],
    ["shows a project's", persistent({ scope: "project:p1" }), builder, yes],
    ["hides another's", persistent({ scope: "project:p1" }), elsewhere, no],
    ["hides one from no", persistent({ scope: "project:p1" }), noProject, no],
  ])("%s", (_name, shape, actor, result) => {
    expect(seeProblem(shape, actor)).toEqual(result);
  });
});

describe("startProblem", () => {
  const own = persistent({ scope: "project:p1" });

  it.each<[string, Shape, ShapeActor, unknown]>([
    ["starts an ephemeral shape in its tree", ephemeral(), builder, yes],
    ["refuses it in another tree", ephemeral(), elsewhere, no],
    ["refuses it to a human", ephemeral(), human, no],
    ["refuses expired", ephemeral({ status: "expired" }), builder, no],
    ["starts an active shape for an agent", persistent(), builder, yes],
    ["starts an active shape for a human", persistent(), human, yes],
    ["refuses a draft", persistent({ status: "draft" }), human, no],
    ["refuses archived", persistent({ status: "archived" }), builder, no],
    ["starts the project's shape", own, builder, yes],
    ["refuses another project's", own, elsewhere, no],
    ["starts any project's for a human", own, human, yes],
  ])("%s", (_name, shape, actor, result) => {
    expect(startProblem(shape, actor)).toEqual(result);
  });
});

describe("approvalReason", () => {
  const others = persistent({ origin: { kind: "agent", id: "reviewer" } });
  const plugins = persistent({ origin: { kind: "plugin", id: "x" } });
  const maorchs = persistent({ origin: { kind: "maorch", id: "maorch" } });
  const humans = persistent({ origin: { kind: "human", id: "owner" } });

  it.each<[string, Shape, ShapeActor, boolean, unknown]>([
    ["none for a human", others, human, true, yes],
    ["none without special powers", others, builder, false, yes],
    ["none for a maorch shape", maorchs, builder, true, yes],
    ["none for a human's shape", humans, builder, true, yes],
    ["none for the agent's own", persistent(), builder, true, yes],
    ["one for another agent's", others, builder, true, no],
    ["one for a plugin's", plugins, builder, true, no],
  ])("gives %s", (_name, shape, actor, powers, result) => {
    expect(approvalReason(shape, actor, powers)).toEqual(result);
  });
});

describe("persistProblem", () => {
  type Request = Parameters<typeof persistProblem>[1];

  function ask(extra: Partial<Request> = {}): Request {
    return {
      actor: builder,
      tainted: false,
      name: "kept",
      scope: "project:p1",
      nested: [],
      shapes: [],
      ...extra,
    };
  }

  it("lets an agent keep a shape in its project", () => {
    expect(persistProblem(ephemeral(), ask())).toBe(yes);
  });

  it.each([human, builder])(
    "refuses a persistent shape to a $kind",
    (actor) => {
      const request = ask({ actor });
      expect(persistProblem(persistent(), request)).toEqual(no);
    },
  );

  it.each([human, builder])(
    "names each nested ephemeral shape to a $kind",
    (actor) => {
      const nested = [
        ephemeral({ name: "first" }),
        persistent(),
        ephemeral({ id: "e2", name: "second" }),
      ];
      const problem = persistProblem(ephemeral(), ask({ actor, nested }));
      expect(problem).toMatch(/first/);
      expect(problem).toMatch(/second/);
    },
  );

  it("lets a human keep a tainted shape globally over a taken name", () => {
    const request = ask({
      actor: human,
      tainted: true,
      scope: "global",
      shapes: [persistent({ name: "kept" })],
    });
    expect(persistProblem(ephemeral({ tainted: true }), request)).toBe(yes);
  });

  it.each([
    ["shape", true, false],
    ["request", false, true],
  ])("refuses an agent a tainted %s", (_name, shape, request) => {
    const problem = persistProblem(
      ephemeral({ tainted: shape }),
      ask({ tainted: request }),
    );
    expect(problem).toEqual(no);
  });

  it.each<[ShapeScope, ShapeActor]>([
    ["global", builder],
    ["plugin:x", builder],
    ["project:p2", builder],
    ["project:p1", noProject],
  ])("refuses an agent the scope %s", (scope, actor) => {
    const request = ask({ scope, actor });
    expect(persistProblem(ephemeral(), request)).toEqual(no);
  });

  it.each<[ShapeScope, "active" | "draft" | "archived"]>([
    ["global", "active"],
    ["global", "archived"],
    ["plugin:x", "draft"],
  ])("refuses an agent a name taken in %s (%s)", (scope, status) => {
    const shapes = [persistent({ name: "kept", scope, status })];
    expect(persistProblem(ephemeral(), ask({ shapes }))).toEqual(no);
  });

  it("ignores the name in ephemeral shapes and other projects", () => {
    const shapes = [
      ephemeral({ name: "kept", scope: "global" }),
      persistent({ name: "kept", scope: "project:p2" }),
    ];
    expect(persistProblem(ephemeral(), ask({ shapes }))).toBe(yes);
  });
});
