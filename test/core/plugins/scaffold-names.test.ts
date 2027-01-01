// A scaffolded agent's name follows the rule of any agent's name; the plugin id
// keeps its own, narrower one.
import { describe, expect, it } from "vitest";
import { BadManifestError } from "../../../src/features/plugins/domain/errors/bad-manifest.error.ts";
import { checkScaffoldRequest } from "../../../src/features/plugins/domain/model/scaffold.ts";

function refusalOf(req: { id: string; agents: string[] }): string {
  try {
    checkScaffoldRequest(req);
  } catch (err) {
    expect(err).toBeInstanceOf(BadManifestError);
    return (err as Error).message;
  }
  throw new Error("did not throw");
}

describe("checkScaffoldRequest", () => {
  it.each(["data_gen", "A1", "_x", "a".repeat(40)])(
    "accepts the agent name '%s'",
    (name) => {
      expect(() =>
        checkScaffoldRequest({ id: "audio", agents: [name] }),
      ).not.toThrow();
    },
  );

  it.each(["a.b", "../x", "a b", ""])("refuses the agent name '%s'", (name) => {
    expect(refusalOf({ id: "audio", agents: [name] })).toBe(
      `agent name '${name}' must be letters, digits, _ and -`,
    );
  });

  it("refuses an id outside a-z, 0-9 and -", () => {
    expect(refusalOf({ id: "A_b", agents: [] })).toBe(
      "id 'A_b' must be 1 to 32 characters of a-z, 0-9 and -",
    );
  });

  it("refuses a reserved id", () => {
    expect(refusalOf({ id: "core", agents: [] })).toBe("id 'core' is reserved");
  });
});
