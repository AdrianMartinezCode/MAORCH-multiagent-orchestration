// Which shape a name means: the project's, then a plugin's, then the global one.
// An ephemeral shape is found by its id only, so it cannot stand in for another.

import type { Shape } from "./shape.ts";

const GLOBAL_PREFIX = "global:";

/**
 * `shapes` holds the latest version of each. Only an active persistent shape is
 * found by name, so a draft or archived one hides none in a wider scope.
 */
export function resolveShape(
  ref: string,
  shapes: readonly Shape[],
  project: string | null,
): { readonly shape: Shape } | { readonly problem: string } {
  const byId = shapes.find((s) => s.lifetime === "ephemeral" && s.id === ref);
  if (byId) return { shape: byId };

  const exact = ref.startsWith(GLOBAL_PREFIX);
  const name = exact ? ref.slice(GLOBAL_PREFIX.length) : ref;
  const named = shapes.filter(
    (s) =>
      s.lifetime === "persistent" && s.status === "active" && s.name === name,
  );
  const nearer = exact
    ? []
    : [
        named.filter(
          (s) => project !== null && s.scope === `project:${project}`,
        ),
        named.filter((s) => s.scope.startsWith("plugin:")),
      ];
  const levels = [...nearer, named.filter((s) => s.scope === "global")];
  const found = levels.find((level) => level.length > 0) ?? [];

  const [first, second] = found;
  if (!first) {
    return {
      problem: `No shape is named \`${ref}\`; use a listed name, or the id of an ephemeral one.`,
    };
  }
  if (second) {
    const scopes = found.map((s) => `\`${s.scope}\``).join(" and ");
    return {
      problem: `\`${ref}\` is a shape of ${scopes}; copy the one you want under another name.`,
    };
  }
  return { shape: first };
}
