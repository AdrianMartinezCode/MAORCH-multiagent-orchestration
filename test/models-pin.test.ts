import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { models as modelsCommand } from "../src/adapters/in/cli/models-command.ts";
import { FakeModel } from "../src/adapters/out/fake/fake-model.ts";
import { CatalogModelGatewayFactory } from "../src/adapters/out/models/catalog-model-gateway.factory.ts";
import type { ModelFactory } from "../src/adapters/out/models/model.factory.ts";
import type { ModelEvent } from "../src/core/model/domain/model/model-call.ts";
import { parseModelsConfig } from "../src/core/model/domain/model/models-config.ts";
import type { ModelGateway } from "../src/core/model/ports/out/model.gateway.ts";
import { systemClock } from "./clock.ts";
import { fsProject, projectDeps } from "./support/agents.ts";

/** The `models` command asks nothing about approvals. */
const unused = (): never => {
  throw new Error("approvals not used");
};
const noApprovals = {
  listPending: { execute: unused },
  decide: { execute: unused },
};

const config = parseModelsConfig(
  {
    providers: {
      groq: {
        baseURL: "https://example.invalid/v1",
        apiKeyEnv: "GROQ_API_KEY",
      },
    },
    models: {
      g: { provider: "groq", model: "llama" },
      a: { provider: "ollama", model: "a" },
      b: { provider: "ollama", model: "b" },
      down: { provider: "ollama", model: "down" },
    },
    chains: {
      keyless: { models: ["g", "b"] },
      rr: { models: ["a", "b"], strategy: "round-robin" },
      first: { models: ["down", "a"] },
      second: { models: ["down", "b"] },
    },
  },
  "test",
);

/** Each model answers with its own name, except `down`, which always fails. */
const factory: ModelFactory = {
  create(spec) {
    return new FakeModel(() => {
      if (spec.id === "down") {
        throw Object.assign(new Error("Connection error."), { status: 503 });
      }
      return [
        {
          type: "done",
          served: { name: spec.id, provider: spec.provider, model: spec.model },
        },
      ];
    }, spec.id);
  },
};

async function done(m: ModelGateway) {
  const events: ModelEvent[] = [];
  for await (const e of m.complete({ model: "x", messages: [], tools: [] }))
    events.push(e);
  const last = events.at(-1);
  if (last?.type !== "done") throw new Error("no done event");
  return last;
}

const catalog = () =>
  new CatalogModelGatewayFactory(config, systemClock, {}, factory);

describe("CatalogModelGatewayFactory, pinned", () => {
  it("names every known model, chain and router for an unknown name", () => {
    expect(() => catalog().get("nope")).toThrow(
      new Error(
        'Unknown model alias "nope" (known: g, a, b, down, keyless, rr, first, second)',
      ),
    );
  });

  it('says "none" for an unknown name in an empty catalog', () => {
    const empty = new CatalogModelGatewayFactory(
      parseModelsConfig({ models: {} }, "test"),
      systemClock,
      {},
      factory,
    );
    expect(() => empty.get("nope")).toThrow(
      new Error('Unknown model alias "nope" (known: none)'),
    );
  });

  it("throws the exact message for a fixed model without its key", () => {
    expect(() => catalog().get("g")).toThrow(
      new Error("GROQ_API_KEY is not set (see .env.example)"),
    );
  });

  it("records a keyless chain member as a failed 401 attempt and goes on", async () => {
    const d = await done(catalog().get("keyless"));
    expect(d.attempts).toEqual([
      {
        model: "g",
        outcome: "failed",
        reason: "auth",
        ms: expect.any(Number),
        status: 401,
        error: "GROQ_API_KEY is not set (see .env.example)",
      },
      { model: "b", outcome: "ok", ms: expect.any(Number) },
    ]);
  });

  it("keeps the round-robin position across get calls", async () => {
    const c = catalog();
    const served = [];
    for (let i = 0; i < 3; i++)
      served.push((await done(c.get("rr"))).served?.name);
    expect(served).toEqual(["a", "b", "a"]);
  });

  it("shares health between the chains of one catalog", async () => {
    const c = catalog();
    await done(c.get("first"));
    const d = await done(c.get("second"));
    expect(d.attempts?.[0]).toEqual({
      model: "down",
      outcome: "skipped",
      reason: "cooling",
    });
    expect(d.served?.name).toBe("b");
  });
});

describe("pnpm cli models, pinned", () => {
  it("prints the whole catalog and the agents line by line", () => {
    const root = mkdtempSync(join(tmpdir(), "models-pin-"));
    try {
      const file = join(root, "models.json");
      writeFileSync(
        file,
        JSON.stringify({
          providers: {
            groq: { baseURL: "https://g/v1", apiKeyEnv: "GROQ_API_KEY" },
          },
          models: {
            g: {
              provider: "groq",
              model: "llama",
              limits: { rpm: 30, rpd: 1000 },
              context: 8000,
              tools: false,
              price: { input: 0.5, output: 1.5 },
            },
          },
          chains: { free: { models: ["g"] } },
          routers: {
            r: {
              rules: [{ name: "code", when: { match: "bug" }, use: "g" }],
              default: "free",
            },
          },
        }),
      );
      for (const [id, model] of [
        ["a", "g"],
        ["b", "zzz"],
      ]) {
        mkdirSync(join(root, "agents", id as string), { recursive: true });
        writeFileSync(
          join(root, "agents", id as string, "agent.md"),
          `---\nmodel: ${model}\n---\nP.\n`,
        );
      }
      const lines: string[] = [];
      modelsCommand(
        {
          store: undefined as never,
          tasks: undefined as never,
          approvals: noApprovals,
          ...projectDeps(fsProject(join(root, "agents"))),
          out: (l) => lines.push(l),
        },
        systemClock,
        file,
        { GROQ_API_KEY: "secret" },
      );
      expect(lines).toEqual([
        "providers:",
        "  openrouter  https://openrouter.ai/api/v1  (OPENROUTER_API_KEY NOT SET)",
        "  ollama  http://127.0.0.1:11434/v1  (no key)",
        "  groq  https://g/v1  (GROQ_API_KEY set)",
        "models:",
        "  g  groq/llama  (context 8000, no tools, 30 rpm, 1000 rpd, $0.5/$1.5 per M)",
        "chains:",
        "  free  g  [priority]",
        "routers:",
        "  r",
        '    code: {"match":"bug"} → g',
        "    default → free",
        "agents:",
        "  a  g  (fixed)",
        "  b  zzz  (unknown)",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
