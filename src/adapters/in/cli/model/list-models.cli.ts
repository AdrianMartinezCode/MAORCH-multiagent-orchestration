import { ListAgentSpecsQuery } from "../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { EntityDeps } from "../../../../core/engine/entity-use-cases.ts";
import type { FindModelKindPort } from "../../../../core/model/ports/in/find-model-kind.port.ts";
import type { GetModelCatalogPort } from "../../../../core/model/ports/in/get-model-catalog.port.ts";
import { FindModelKindQuery } from "../../../../core/model/queries/find-model-kind/find-model-kind.query.ts";
import { GetModelCatalogQuery } from "../../../../core/model/queries/get-model-catalog/get-model-catalog.query.ts";

/**
 * `pnpm cli models`: prints the catalog (ADR 0062): providers and whether their
 * key is set, models, chains, routers, and what each native and agy agent uses.
 * Never a key.
 */
export function listModelsCli({
  getModelCatalog,
  findModelKind,
  agents,
  out,
}: {
  getModelCatalog: GetModelCatalogPort;
  findModelKind: FindModelKindPort;
  agents: Pick<EntityDeps["agents"], "listSpecs">;
  out: (line: string) => void;
}): void {
  const view = getModelCatalog.execute(new GetModelCatalogQuery());
  out("providers:");
  for (const p of view.providers) {
    const key = p.keyEnv
      ? `${p.keyEnv} ${p.keySet ? "set" : "NOT SET"}`
      : "no key";
    out(`  ${p.name}  ${p.baseURL}  (${key})`);
  }
  out("models:");
  for (const m of view.models) {
    const extras = [
      m.context && `context ${m.context}`,
      m.tools === false && "no tools",
      m.limits?.rpm && `${m.limits.rpm} rpm`,
      m.limits?.rpd && `${m.limits.rpd} rpd`,
      m.price && `$${m.price.input}/$${m.price.output} per M`,
    ].filter(Boolean);
    const tail = extras.length > 0 ? `  (${extras.join(", ")})` : "";
    out(`  ${m.name}  ${m.provider}/${m.model}${tail}`);
  }
  out("chains:");
  for (const c of view.chains) {
    out(`  ${c.name}  ${c.models.join(" > ")}  [${c.strategy}]`);
  }
  out("routers:");
  for (const r of view.routers) {
    out(`  ${r.name}`);
    for (const rule of r.rules) {
      out(`    ${rule.name}: ${JSON.stringify(rule.when)} → ${rule.use}`);
    }
    out(`    default → ${r.default}`);
  }
  const users = agents.listSpecs
    .execute(new ListAgentSpecsQuery())
    .filter(
      (s) => (s.route === "provider" || s.route === "antigravity") && s.model,
    );
  out(users.length > 0 ? "agents:" : "agents: none use a provider route");
  for (const spec of users) {
    if (!spec.model) continue;
    // An agy agent's model is one of agy's slugs, not a catalog name.
    const kind =
      spec.route === "antigravity"
        ? "antigravity-cli"
        : (findModelKind.execute(new FindModelKindQuery(spec.model)) ??
          "unknown");
    out(`  ${spec.id}  ${spec.model}  (${kind === "model" ? "fixed" : kind})`);
  }
}
