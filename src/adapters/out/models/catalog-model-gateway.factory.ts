import type { CatalogView } from "../../../core/model/domain/model/model-catalog.ts";
import type { Classified } from "../../../core/model/domain/model/model-error.ts";
import {
  type HealthView,
  ModelHealth,
  type Unavailable,
} from "../../../core/model/domain/model/model-health.ts";
import {
  type NameKind,
  nameKind,
} from "../../../core/model/domain/model/model-name.ts";
import {
  type ChainEntry,
  type Limits,
  type ModelEntry,
  type ModelsConfig,
  type RouterEntry,
  splitInline,
} from "../../../core/model/domain/model/models-config.ts";
import type { ModelGateway } from "../../../core/model/ports/out/model.gateway.ts";
import type { ModelCatalogReader } from "../../../core/model/ports/out/model-catalog.reader.ts";
import type { ModelGatewayFactory } from "../../../core/model/ports/out/model-gateway.factory.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import { ChainModelGateway, type Member } from "./chain-model.gateway.ts";
import { MissingKeyModelGateway } from "./missing-key-model.gateway.ts";
import type { ModelFactory } from "./model.factory.ts";
import { RouterModelGateway } from "./router-model.gateway.ts";

// Names → adapters (ADR 0062): a model, a chain, a router, or an inline chain
// (`a > b`). Adapters are built on first use and reused, so chains keep their
// round-robin position and every chain shares one health tracker.

const DEFAULT_TIMEOUT_MS = 120_000;

/** Every model's health, in memory and shared by every chain of the process. */
export class Health {
  private readonly state = new Map<string, ModelHealth>();

  constructor(
    private readonly now: () => number,
    private readonly limits: (model: string) => Limits | undefined = () =>
      undefined,
  ) {}

  private of(model: string): ModelHealth {
    return this.state.get(model) ?? ModelHealth.fresh();
  }

  unavailable(model: string): Unavailable | undefined {
    return ModelHealth.unavailable(
      this.of(model),
      this.now(),
      this.limits(model),
    );
  }

  started(model: string): void {
    this.state.set(model, ModelHealth.started(this.of(model), this.now()));
  }

  succeeded(model: string): void {
    this.state.set(model, ModelHealth.succeeded(this.of(model)));
  }

  failed(model: string, c: Classified): void {
    this.state.set(model, ModelHealth.failed(this.of(model), c, this.now()));
  }

  /** A copy of every model's state, for the API. */
  snapshot(): Record<string, HealthView> {
    const now = this.now();
    return Object.fromEntries(
      [...this.state].map(([model, h]) => [model, ModelHealth.view(h, now)]),
    );
  }
}

export class CatalogModelGatewayFactory
  implements ModelGatewayFactory, ModelCatalogReader
{
  readonly health: Health;
  private readonly direct = new Map<string, ModelGateway>();
  private readonly composed = new Map<string, ModelGateway>();

  constructor(
    readonly config: ModelsConfig,
    private readonly clock: Clock,
    /** Where provider keys are read from; `main/` passes the environment. */
    private readonly env: NodeJS.ProcessEnv,
    /** Builds the client for each model; `main/` passes the OpenAI one. */
    private readonly factory: ModelFactory,
  ) {
    this.health = new Health(
      () => clock.now(),
      (m) => config.models[m]?.limits,
    );
  }

  kind(name: string): NameKind | undefined {
    return nameKind(this.config, name);
  }

  /** The adapter for a name; throws on an unknown name, or a fixed model without its key or address. */
  get(name: string): ModelGateway {
    const kind = this.kind(name);
    if (kind === "model") return this.model(name);
    if (!kind) {
      const known = [
        ...Object.keys(this.config.models),
        ...Object.keys(this.config.chains),
        ...Object.keys(this.config.routers),
      ];
      throw new Error(
        `Unknown model alias "${name}" (known: ${known.join(", ") || "none"})`,
      );
    }
    let adapter = this.composed.get(name);
    if (!adapter) {
      adapter = this.compose(name, kind);
      this.composed.set(name, adapter);
    }
    return adapter;
  }

  private compose(name: string, kind: NameKind): ModelGateway {
    if (kind === "router") {
      const router = this.config.routers[name] as RouterEntry;
      return new RouterModelGateway(name, router, (target) => this.get(target));
    }
    const chain: ChainEntry =
      kind === "chain"
        ? (this.config.chains[name] as ChainEntry)
        : { models: splitInline(name), strategy: "priority" };
    const members: Member[] = chain.models.map((m) => {
      const entry = this.config.models[m] as ModelEntry;
      return {
        adapter:
          this.leaf(m, 0) ?? new MissingKeyModelGateway(m, this.unsetEnv(m)),
        ...(entry.tools !== undefined && { tools: entry.tools }),
        ...(entry.context !== undefined && { context: entry.context }),
      };
    });
    return new ChainModelGateway(
      name,
      members,
      this.health,
      this.clock,
      chain.strategy,
    );
  }

  /** A fixed model: one client retry, as before chains existed. */
  private model(name: string): ModelGateway {
    let adapter = this.direct.get(name);
    if (!adapter) {
      const leaf = this.leaf(name, 1);
      if (!leaf) {
        throw new Error(
          `${this.unsetEnv(name)} is not set (see config/env.example)`,
        );
      }
      adapter = leaf;
      this.direct.set(name, adapter);
    }
    return adapter;
  }

  /** The variable to name for a model `leaf` could not build. */
  private unsetEnv(name: string): string {
    const entry = this.config.models[name] as ModelEntry;
    const p = this.config.providers[entry.provider];
    if (p?.apiKeyEnv && !this.env[p.apiKeyEnv]) return p.apiKeyEnv;
    return p?.baseURLEnv ?? "baseURL";
  }

  /** Undefined when the provider's key is not set, or there is no address. */
  private leaf(name: string, maxRetries: number): ModelGateway | undefined {
    const entry = this.config.models[name] as ModelEntry;
    const provider = this.config.providers[entry.provider];
    if (!provider) throw new Error(`model "${name}": unknown provider`);
    const keyEnv = provider.apiKeyEnv;
    const apiKey = keyEnv ? this.env[keyEnv] : "none"; // keyless servers ignore it
    // An empty address would make the client use its own public one.
    const baseURL = this.baseURL(entry);
    if (!apiKey || !baseURL) return undefined;
    return this.factory.create({
      id: name,
      provider: entry.provider,
      model: entry.model,
      baseURL,
      apiKey,
      maxRetries,
      timeoutMs: provider.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ...(entry.context !== undefined && { contextWindow: entry.context }),
      ...(entry.price && { price: entry.price }),
    });
  }

  private baseURL(entry: ModelEntry): string {
    const p = this.config.providers[entry.provider];
    const fromEnv = p?.baseURLEnv ? this.env[p.baseURLEnv] : undefined;
    // Empty counts as unset, as in `view`.
    return entry.baseURL || fromEnv || p?.baseURL || "";
  }

  view(): CatalogView {
    const c = this.config;
    return {
      providers: Object.entries(c.providers).map(([name, p]) => ({
        name,
        baseURL: (p.baseURLEnv && this.env[p.baseURLEnv]) || p.baseURL || "",
        ...(p.apiKeyEnv && { keyEnv: p.apiKeyEnv }),
        keySet: !p.apiKeyEnv || Boolean(this.env[p.apiKeyEnv]),
      })),
      models: Object.entries(c.models).map(([name, m]) => ({ name, ...m })),
      chains: Object.entries(c.chains).map(([name, ch]) => ({ name, ...ch })),
      routers: Object.entries(c.routers).map(([name, r]) => ({ name, ...r })),
      health: this.health.snapshot(),
    };
  }
}
