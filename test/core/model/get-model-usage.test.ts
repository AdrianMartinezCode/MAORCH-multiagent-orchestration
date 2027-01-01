import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { ListAgentSpecsPort } from "../../../src/core/agent/ports/in/list-agent-specs.port.ts";
import type { CatalogView } from "../../../src/core/model/domain/model/model-catalog.ts";
import type { NameKind } from "../../../src/core/model/domain/model/model-name.ts";
import type { FindModelKindPort } from "../../../src/core/model/ports/in/find-model-kind.port.ts";
import type { GetModelCatalogPort } from "../../../src/core/model/ports/in/get-model-catalog.port.ts";
import { GetModelUsageQuery } from "../../../src/core/model/queries/get-model-usage/get-model-usage.query.ts";
import { GetModelUsageUseCase } from "../../../src/core/model/queries/get-model-usage/get-model-usage.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

const view: CatalogView = {
  providers: [{ name: "p", baseURL: "u", keySet: true }],
  models: [{ name: "g", provider: "p", model: "llama" }],
  chains: [],
  routers: [],
  health: {},
};

function setup(specs: AgentSpec[], kinds: Record<string, NameKind> = {}) {
  const asked: string[] = [];
  const getModelCatalog: GetModelCatalogPort = { execute: () => view };
  const listSpecs: ListAgentSpecsPort = { execute: () => specs };
  const findModelKind: FindModelKindPort = {
    execute: ({ name }) => {
      asked.push(name);
      return kinds[name];
    },
  };
  const useCase = new GetModelUsageUseCase(
    getModelCatalog,
    listSpecs,
    findModelKind,
  );
  return { usage: () => useCase.execute(new GetModelUsageQuery()), asked };
}

describe("GetModelUsageUseCase", () => {
  it("answers the catalog view", () => {
    expect(setup([]).usage()).toEqual({ catalog: view, users: [] });
  });

  it("lists only provider and antigravity specs with a model, in listSpecs order", () => {
    const { usage } = setup([
      anAgentSpec({ id: "z", route: "provider", model: "g" }),
      anAgentSpec({ id: "claude", route: "claude-code", model: "sonnet" }),
      anAgentSpec({ id: "bare", route: "provider" }),
      anAgentSpec({ id: "a", route: "antigravity", model: "slug" }),
      anAgentSpec({ id: "agy-bare", route: "antigravity" }),
    ]);

    expect(usage().users.map((u) => [u.id, u.model])).toEqual([
      ["z", "g"],
      ["a", "slug"],
    ]);
  });

  it("gives antigravity-cli for an antigravity agent, without asking for the kind", () => {
    const { usage, asked } = setup(
      [anAgentSpec({ id: "a", route: "antigravity", model: "g" })],
      { g: "model" },
    );

    expect(usage().users).toEqual([
      { id: "a", model: "g", kind: "antigravity-cli" },
    ]);
    expect(asked).toEqual([]);
  });

  it("gives a provider agent the kind of its model name", () => {
    const { usage } = setup(
      [
        anAgentSpec({ id: "a", route: "provider", model: "g" }),
        anAgentSpec({ id: "b", route: "provider", model: "c" }),
      ],
      { g: "model", c: "chain" },
    );

    expect(usage().users).toEqual([
      { id: "a", model: "g", kind: "model" },
      { id: "b", model: "c", kind: "chain" },
    ]);
  });

  it("leaves the kind undefined for an unknown model name", () => {
    const { usage } = setup([
      anAgentSpec({ id: "a", route: "provider", model: "nope" }),
    ]);

    expect(usage().users).toEqual([
      { id: "a", model: "nope", kind: undefined },
    ]);
  });
});
