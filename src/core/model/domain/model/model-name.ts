import { type ModelsConfig, splitInline } from "./models-config.ts";

/** What a configured name is (ADR 0062); `inline` is a chain written as `a > b`. */
export type NameKind = "model" | "chain" | "router" | "inline";

export function nameKind(
  config: ModelsConfig,
  name: string,
): NameKind | undefined {
  if (name in config.models) return "model";
  if (name in config.chains) return "chain";
  if (name in config.routers) return "router";
  const parts = splitInline(name);
  if (parts.length > 1 && parts.every((p) => p in config.models)) {
    return "inline";
  }
  return undefined;
}
