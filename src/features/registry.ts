import type {
  BaseContext,
  Interceptor,
} from "../core/engine/tool-call/interceptor.ts";
import type { Action } from "../core/gate/domain/model/action.ts";
import type {
  AnyFeatureTool,
  ExternalPart,
  ExternalTool,
  Feature,
  FeatureAction,
  FieldSpec,
} from "./types.ts";

/** A clash between features, or a registry read before `main` filled it. */
export class RegistryError extends Error {
  override name = "RegistryError";
}

/** The lookups core reads: the core slots only. The adapter slots are in `adapter-registry.ts`. */
export type Registry = {
  features: Feature[];
  /** Feature tools by call name. */
  tools: Map<string, AnyFeatureTool & { feature: string }>;
  /** Feature tools by the action kind they make. */
  terms: Map<string, AnyFeatureTool & { feature: string }>;
  fields: Map<string, FieldSpec & { feature: string }>;
  /** The keys features add to `team.md`. */
  teamFields: Map<string, FieldSpec & { feature: string }>;
  factNames: Map<string, string>;
  /** Typed against the base context, so they run on every path. */
  interceptors: Interceptor<BaseContext>[];
  external: Map<string, ExternalTool & { feature: string }>;
  /** Each feature's external part, in load order. */
  externalParts: (ExternalPart & { feature: string })[];
  /** Workflow kind runtimes by kind name (ADR 0122). */
  workflowKinds: Map<
    string,
    {
      create: NonNullable<Feature["workflowKinds"]>[string];
      feature: string;
    }
  >;
};

/** Adds `value` under `key`, or throws when another feature already has it. */
export function claim<T>(
  map: Map<string, T>,
  key: string,
  value: T,
  what: string,
  owner: (v: T) => string,
) {
  const prev = map.get(key);
  if (prev !== undefined) {
    throw new RegistryError(
      `duplicate ${what} '${key}' in features '${owner(prev)}' and '${owner(value)}'`,
    );
  }
  map.set(key, value);
}

/** Builds the lookup maps; throws `RegistryError` on any clash or missing dependency. */
export function buildRegistry(features: Feature[]): Registry {
  const ids = new Set<string>();
  for (const f of features) {
    if (ids.has(f.id)) throw new RegistryError(`duplicate feature '${f.id}'`);
    ids.add(f.id);
  }
  const reg: Registry = {
    features,
    tools: new Map(),
    terms: new Map(),
    fields: new Map(),
    teamFields: new Map(),
    factNames: new Map(),
    interceptors: [],
    external: new Map(),
    externalParts: [],
    workflowKinds: new Map(),
  };
  for (const f of features) {
    const feature = f.id;
    const byFeature = (v: { feature: string }) => v.feature;
    for (const dep of f.dependsOn ?? []) {
      if (!ids.has(dep)) {
        throw new RegistryError(
          `feature '${feature}' depends on missing feature '${dep}'`,
        );
      }
    }
    for (const t of f.tools ?? []) {
      claim(reg.tools, t.name, { ...t, feature }, "tool", byFeature);
      // Several tools of one feature may make one kind; another feature may not.
      if (reg.terms.get(t.kind)?.feature !== feature) {
        claim(reg.terms, t.kind, { ...t, feature }, "action kind", byFeature);
      }
    }
    if (f.external) reg.externalParts.push({ ...f.external, feature });
    for (const t of f.external?.tools ?? []) {
      claim(
        reg.external,
        t.name,
        { ...t, feature },
        "external tool",
        byFeature,
      );
    }
    for (const s of f.frontmatter ?? []) {
      claim(reg.fields, s.key, { ...s, feature }, "frontmatter key", byFeature);
    }
    for (const s of f.teamFrontmatter ?? []) {
      claim(
        reg.teamFields,
        s.key,
        { ...s, feature },
        "team frontmatter key",
        byFeature,
      );
    }
    for (const name of f.factNames ?? []) {
      claim(reg.factNames, name, feature, "fact name", (v) => v);
    }
    reg.interceptors.push(...(f.interceptors ?? []));
    for (const [kind, create] of Object.entries(f.workflowKinds ?? {})) {
      claim(
        reg.workflowKinds,
        kind,
        { create, feature },
        "workflow kind",
        byFeature,
      );
    }
  }
  return reg;
}

let built: Registry | undefined;

/** Fills the registry. `main` does it once at start, tests in their setup. */
export function installRegistry(features: Feature[]): void {
  built = buildRegistry(features);
}

/** What the installed features add; reading it before that throws. */
export const registry: Registry = new Proxy({} as Registry, {
  get(_target, key) {
    if (!built) throw new RegistryError("no features installed yet");
    return Reflect.get(built, key);
  },
});

/** The action came from a feature tool: its kind is in `registry.terms`. */
export function isFeatureAction(
  action: Action | FeatureAction,
): action is FeatureAction {
  return registry.terms.has(action.kind);
}
