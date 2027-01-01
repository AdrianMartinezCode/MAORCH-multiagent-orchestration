// The violations still listed in test/layers-old-names.json: a list that only
// shrinks.

/**
 * The violations each file may still have, as `"<kind>: <detail>"` of its
 * `<kind>: <file> -> <detail>` line.
 */
export type OldNames = Readonly<Record<string, readonly string[]>>;

/** What may be listed: never an import, external or call violation. */
const LISTABLE_KINDS = [
  "banned",
  "naming",
  "suffix",
  "folder",
  "store",
  "repository",
  "entity",
  "implements",
  "extends",
];

const oldName = (kind: string, file: string, detail: string) =>
  `${kind}: ${file} -> ${detail}`;

/**
 * Whether an import may wait for a later slice: only of an entity's out port,
 * which a move of that entity's folder exposes, and never from a domain.
 */
const importMayWait = (file: string, target: string): boolean =>
  /^src\/core\/[^/]+\/ports\/out\//.test(target) && !file.includes("/domain/");

/** The violation line `entry` of `file` allows; none for another kind. */
function allowedLine(file: string, entry: string): string | undefined {
  const [, kind, detail] = /^([^:]+): (.+)$/.exec(entry) ?? [];
  if (!kind || !detail) return undefined;
  return LISTABLE_KINDS.includes(kind) ||
    (kind === "import" && importMayWait(file, detail))
    ? oldName(kind, file, detail)
    : undefined;
}

/** `violations` without the listed old names, plus the entries none matches. */
export function applyOldNames(
  violations: readonly string[],
  allowed: OldNames,
): string[] {
  const found = new Set(violations);
  const gone: string[] = [];
  for (const [file, entries] of Object.entries(allowed)) {
    for (const entry of entries) {
      const line = allowedLine(file, entry);
      if (!line || !found.delete(line)) {
        gone.push(`old-name-gone: ${file} -> ${entry}`);
      }
    }
  }
  return [...found, ...gone].sort();
}

/** `allowed` with only the entries a violation still matches. */
export function pruneOldNames(
  violations: readonly string[],
  allowed: OldNames,
): Record<string, string[]> {
  const found = new Set(violations);
  return Object.fromEntries(
    Object.entries(allowed).flatMap(([file, entries]) => {
      const kept = entries.filter((entry) => {
        const line = allowedLine(file, entry);
        return line !== undefined && found.has(line);
      });
      return kept.length > 0 ? [[file, kept]] : [];
    }),
  );
}
