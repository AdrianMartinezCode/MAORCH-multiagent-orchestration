import { describe, expect, it } from "vitest";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";

describe("AgentConfigError", () => {
  it("keeps the problem without the file and the field", () => {
    const error = new AgentConfigError("agent.md", "model", "is unknown");
    expect(error.problem).toBe("is unknown");
  });

  it("keeps the problem without the file when there is no field", () => {
    const error = new AgentConfigError("agent.md", null, "is missing");
    expect(error.problem).toBe("is missing");
  });
});
