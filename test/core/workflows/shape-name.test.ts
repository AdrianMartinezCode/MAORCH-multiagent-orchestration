import { describe, expect, it } from "vitest";
import { resolveShape } from "../../../src/features/workflows/domain/model/shape-name.ts";
import { ephemeral, persistent } from "./support/shapes.ts";

const global = persistent({ id: "g" });
const plugin = persistent({ id: "x", scope: "plugin:x" });
const project = persistent({ id: "p", scope: "project:p1" });

describe("resolveShape", () => {
  it.each(["active", "expired"] as const)(
    "finds an %s ephemeral shape by its id",
    (status) => {
      const shape = ephemeral({ status });
      expect(resolveShape("e1", [shape], "p1")).toEqual({ shape });
    },
  );

  it("does not find an ephemeral shape by name", () => {
    expect(resolveShape("review-loop", [ephemeral()], "p1")).toEqual({
      problem: expect.stringContaining("review-loop"),
    });
  });

  it.each(["draft", "archived"] as const)(
    "does not find a %s shape by name",
    (status) => {
      const shapes = [persistent({ status })];
      expect(resolveShape("review-loop", shapes, "p1")).toEqual({
        problem: expect.stringContaining("review-loop"),
      });
    },
  );

  it("takes the project's shape before a plugin's and the global one", () => {
    const shapes = [global, plugin, project];
    expect(resolveShape("review-loop", shapes, "p1")).toEqual({
      shape: project,
    });
  });

  it.each(["p2", null])(
    "takes a plugin's shape before the global one in project %s",
    (key) => {
      const shapes = [global, plugin, project];
      expect(resolveShape("review-loop", shapes, key)).toEqual({
        shape: plugin,
      });
    },
  );

  it("takes the global shape when no nearer one has the name", () => {
    expect(resolveShape("review-loop", [project, global], "p2")).toEqual({
      shape: global,
    });
  });

  it("names the global shape exactly with global:", () => {
    const shapes = [project, plugin, global];
    expect(resolveShape("global:review-loop", shapes, "p1")).toEqual({
      shape: global,
    });
  });

  it("names both scopes when two plugins have the name", () => {
    const other = persistent({ id: "y", scope: "plugin:y" });
    const result = resolveShape("review-loop", [plugin, other], "p1");
    expect(result).toEqual({
      problem: expect.stringContaining("plugin:x"),
    });
    expect(result).toEqual({
      problem: expect.stringContaining("plugin:y"),
    });
  });

  it("gives a problem with the ref when nothing has it", () => {
    expect(resolveShape("nothing-here", [global], "p1")).toEqual({
      problem: expect.stringContaining("nothing-here"),
    });
  });
});
