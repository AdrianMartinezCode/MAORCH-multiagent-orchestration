import { describe, expect, it } from "vitest";
import {
  checkAgentConfig,
  parseAgentConfig,
} from "../../../src/core/agent/domain/model/agent-config.ts";
import type { ParseCapabilities } from "../../../src/core/agent/domain/model/agent-fields.ts";
import type { FieldSpec } from "../../../src/core/agent/domain/model/field-spec.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";

const FILE = "/r/agents/worker/agent.md";
const noCapabilities: ParseCapabilities = () => [];
const FEATURE = new Map<string, FieldSpec>([
  ["colour", { key: "colour", type: "string", specKey: "teamColour" }],
]);

const parse = (
  data: unknown,
  fields: ReadonlyMap<string, FieldSpec> = new Map(),
) => parseAgentConfig(data, FILE, noCapabilities, fields);

describe("parseAgentConfig", () => {
  it("reads a feature's field it is given into fields by its specKey", () => {
    expect(parse({ colour: "red" }, FEATURE).fields).toEqual({
      teamColour: "red",
    });
  });

  it("ignores a feature's key it is not given", () => {
    const config = parse({ colour: "red" });
    expect(config.runner).toBe("native");
    expect(config.fields).toBeUndefined();
  });

  it("refuses frontmatter that is not a mapping", () => {
    expect(() => parse(["a"])).toThrow(AgentConfigError);
    expect(() => parse(["a"])).toThrow("frontmatter must be a YAML mapping");
  });

  it("refuses a key another runner reads", () => {
    const data = { runner: "native", bash: ["ls"] };
    expect(() => parse(data)).toThrow(AgentConfigError);
    expect(() => parse(data)).toThrow('"bash" is read by runner');
  });
});

describe("checkAgentConfig", () => {
  it("refuses a native agent without a model", () => {
    const config = parse({ runner: "native" });
    expect(() => checkAgentConfig(config, FILE)).toThrow(AgentConfigError);
    expect(() => checkAgentConfig(config, FILE)).toThrow('"model" is required');
  });
});
