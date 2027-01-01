import type { GetModelUsagePort } from "../../../../core/model/ports/in/get-model-usage.port.ts";
import { GetModelUsageQuery } from "../../../../core/model/queries/get-model-usage/get-model-usage.query.ts";

/**
 * `pnpm cli models`: prints the catalog (ADR 0062): providers and whether their
 * key is set, models, chains, routers, and what each native and agy agent uses.
 * Never a key.
 */
export function listModelsCli({
  getModelUsage,
  out,
}: {
  getModelUsage: GetModelUsagePort;
  out: (line: string) => void;
}): void {
  const { catalog: view, users } = getModelUsage.execute(
    new GetModelUsageQuery(),
  );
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
  out(users.length > 0 ? "agents:" : "agents: none use a provider route");
  for (const { id, model, kind = "unknown" } of users) {
    out(`  ${id}  ${model}  (${kind === "model" ? "fixed" : kind})`);
  }
}
