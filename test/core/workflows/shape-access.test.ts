import { describe, expect, it } from "vitest";
import type {
  Shape,
  ShapeScope,
} from "../../../src/features/workflows/domain/model/shape.ts";
import {
  approvalReason,
  changeProblem,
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
  ])("gives %s", (_name, shape, actor, specialPowers, result) => {
    const request = { actor, specialPowers, nested: [] };
    expect(approvalReason(shape, request)).toEqual(result);
  });

  const helper = persistent({
    id: "s2",
    name: "helper",
    origin: { kind: "agent", id: "reviewer" },
  });
  const ask = (
    nested: readonly Shape[],
    actor: ShapeActor = builder,
    specialPowers = true,
  ) => approvalReason(persistent(), { actor, specialPowers, nested });

  it("names a nested shape that another agent made", () => {
    const reason = ask([helper]);
    expect(reason).toMatch(/helper/);
    expect(reason).toMatch(/s2/);
  });

  it("gives none when every nested shape may be started", () => {
    expect(ask([persistent(), maorchs, humans])).toBe(yes);
  });

  it("names a nested shape given twice once", () => {
    expect(ask([helper, helper])?.match(/helper/g)).toHaveLength(1);
  });

  it("gives none for nested shapes to a human or without powers", () => {
    expect(ask([helper], human)).toBe(yes);
    expect(ask([helper], builder, false)).toBe(yes);
  });
});

describe("changeProblem", () => {
  type Request = Parameters<typeof changeProblem>[1];

  function ask(extra: Partial<Request> = {}): Request {
    return { actor: builder, tainted: false, nested: [], ...extra };
  }

  const own = persistent({ scope: "project:p1" });
  const by = (kind: "maorch" | "plugin" | "human", scope: ShapeScope) =>
    persistent({ scope, origin: { kind, id: "x" } });
  const passing = [
    ephemeral({ name: "first" }),
    persistent(),
    ephemeral({ id: "e2", name: "second" }),
  ];

  it.each<[string, Shape]>([
    ["an expired ephemeral shape", ephemeral({ status: "expired" })],
    ["another tree's shape", ephemeral({ topTask: "t2" })],
    ["an archived shape", persistent({ status: "archived" })],
    ["another project's shape", persistent({ scope: "project:p9" })],
  ])("refuses an agent %s as seeProblem does", (_name, shape) => {
    const problem = seeProblem(shape, builder);
    expect(problem).toEqual(no);
    expect(changeProblem(shape, ask())).toBe(problem);
  });

  it.each<[string, Shape]>([
    ["its tree's ephemeral shape", ephemeral()],
    ["its project's shape", own],
    ["a draft", persistent({ scope: "project:p1", status: "draft" })],
    [
      "another agent's shape",
      persistent({
        scope: "project:p1",
        origin: { kind: "agent", id: "reviewer" },
      }),
    ],
    [
      "a shape made while tainted",
      persistent({ scope: "project:p1", tainted: true }),
    ],
  ])("lets an agent change %s", (_name, shape) => {
    expect(changeProblem(shape, ask())).toBe(yes);
  });

  it.each<[string, Shape, ShapeActor]>([
    ["a global shape", persistent(), builder],
    ["a plugin's scope", persistent({ scope: "plugin:x" }), builder],
    ["any, without a project", persistent(), noProject],
  ])("refuses an agent %s", (_name, shape, actor) => {
    expect(changeProblem(shape, ask({ actor }))).toEqual(no);
  });

  it.each([
    by("maorch", "global"),
    by("plugin", "plugin:x"),
    by("human", "project:p1"),
  ])("tells an agent to copy a $origin.kind shape", (shape) => {
    expect(changeProblem(shape, ask())).toMatch(/copy it under another name/);
  });

  it("refuses a tainted agent a persistent shape", () => {
    expect(changeProblem(own, ask({ tainted: true }))).toMatch(/tainted/);
  });

  it.each([human, builder])(
    "names to a $kind each ephemeral shape a persistent one would nest",
    (actor) => {
      const problem = changeProblem(own, ask({ actor, nested: passing }));
      expect(problem).toMatch(/first/);
      expect(problem).toMatch(/second/);
    },
  );

  it("lets a tainted agent nest ephemeral shapes in an ephemeral one", () => {
    const request = ask({ tainted: true, nested: passing });
    expect(changeProblem(ephemeral(), request)).toBe(yes);
  });

  it.each<[string, Shape]>([
    ["a global one", persistent()],
    ["a plugin scope's", persistent({ scope: "plugin:x" })],
    ["a project's", persistent({ scope: "project:p9" })],
    ["an archived one", persistent({ status: "archived" })],
    [
      "a human's",
      persistent({ origin: { kind: "human", id: "owner" }, tainted: true }),
    ],
  ])("lets a human change %s, also from a tainted thread", (_name, shape) => {
    const request = ask({ actor: human, tainted: true });
    expect(changeProblem(shape, request)).toBe(yes);
  });

  it.each([by("maorch", "global"), by("plugin", "plugin:x")])(
    "tells a human to copy a $origin.kind shape",
    (shape) => {
      const problem = changeProblem(shape, ask({ actor: human }));
      expect(problem).toMatch(/copy it under another name/);
    },
  );

  it("tells a human to make an ephemeral shape persistent first", () => {
    const problem = changeProblem(ephemeral(), ask({ actor: human }));
    expect(problem).toMatch(/make it persistent first/);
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

  it.each<[string, Shape]>([
    ["an expired ephemeral shape", ephemeral({ status: "expired" })],
    ["another tree's shape", ephemeral({ topTask: "t2" })],
  ])("keeps %s for a human but not for an agent", (_name, shape) => {
    const hidden = seeProblem(shape, builder);
    expect(hidden).toEqual(no);
    expect(persistProblem(shape, ask())).toBe(hidden);
    expect(persistProblem(shape, ask({ actor: human }))).toBe(yes);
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
