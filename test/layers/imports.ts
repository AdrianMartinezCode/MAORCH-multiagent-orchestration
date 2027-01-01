// What a file may import, from src/ and from outside it, and what core may not
// call: the import table of layout.md.
import { posix } from "node:path";
import { findSpecifiers } from "../../scripts/lib/specifiers.ts";
import {
  classify,
  isCore,
  isOutPort,
  type Place,
  REGISTRIES_OUTSIDE_ENGINE,
} from "./places.ts";

/** `node:` modules a core file may use: pure string work. */
// node:util for isDeepStrictEqual, a pure comparison (the plans tool uses it).
// node:crypto for hashing (blob sha, result hash, split of an id): deterministic, no I/O (evals judge).
const PURE_EXTERNALS = new Set([
  "node:path",
  "node:path/posix",
  "node:util",
  "node:crypto",
]);

/** Features each feature names in `dependsOn`, read from its `index.ts`. */
export function featureDeps(files: Record<string, string>) {
  const deps = new Map<string, string[]>();
  for (const [file, source] of Object.entries(files)) {
    const id = /^src\/features\/([^/]+)\/index\.ts$/.exec(file)?.[1];
    const list = /\bdependsOn\s*:\s*\[([^\]]*)\]/.exec(source)?.[1];
    if (id && list) {
      deps.set(
        id,
        [...list.matchAll(/["']([^"']+)["']/g)].flatMap((m) => m[1] ?? []),
      );
    }
  }
  return deps;
}

/** An entity's public files (layout.md). */
function isPublic(file: string, place: Place): boolean {
  if (place.layer === "domain") return true;
  if (place.layer === "ports") return place.side === "in";
  if (place.layer !== "commands" && place.layer !== "queries") return false;
  return /\.(command|query)\.ts$/.test(file);
}

/** Core (not an adapter): the import table of layout.md. */
function coreMayImport(
  from: Place,
  target: string,
  to: Place,
  deps: string[],
): boolean {
  const process = ["commands", "queries", "engine"].includes(from.layer);
  if (to.layer === "bridge") return process;
  // Core never names a feature; a feature names those in its dependsOn.
  if (
    to.feature !== undefined &&
    to.feature !== from.feature &&
    !deps.includes(to.feature)
  ) {
    return false;
  }
  // The domain takes data, never something to read it with (patterns.md).
  if (from.layer === "domain" && to.layer === "ports") return false;
  if (!to.entityFirst) return false;
  if (to.layer === "shared") return true;
  const own = to.entity === from.entity && to.feature === from.feature;
  switch (from.layer) {
    case "shared":
      return to.layer === "domain" && !to.feature;
    case "domain":
      return to.layer === "domain";
    case "ports":
      return (
        to.layer === "domain" ||
        (own && /\.(command|query)\.ts$/.test(target)) ||
        // An out port may return another of its entity: a repository of readers.
        (own && from.side === "out" && isOutPort(to))
      );
    case "commands":
    case "queries":
      return (
        isPublic(target, to) ||
        (own &&
          (to.layer === "ports" ||
            (to.layer === from.layer && to.useCase === from.useCase))) ||
        // The use cases of the feature share the one registry kept beside them.
        (own && REGISTRIES_OUTSIDE_ENGINE.includes(target))
      );
    case "engine":
      return to.layer === "engine" || isPublic(target, to) || isOutPort(to);
    default:
      return false;
  }
}

/** An outer file importing an entity's or an adapter's. */
function outsideMayImport(
  from: Place,
  target: string,
  to: Place,
  deps: string[],
): boolean {
  if (from.layer === "main") return true;
  // Outside features, only contract and the feature entries reach a feature's
  // files.
  if (
    to.feature !== undefined &&
    from.feature === undefined &&
    !["contract", "feature-index"].includes(from.layer)
  ) {
    return false;
  }
  if (from.layer === "feature-index") return true;
  // The adapter side of the feature contract names adapter types, as today.
  if (to.layer === "adapters") return from.layer === "adapter-bridge";
  if (
    to.feature !== undefined &&
    from.feature !== undefined &&
    to.feature !== from.feature &&
    !deps.includes(to.feature)
  ) {
    return false;
  }
  if (to.layer === "shared" || isPublic(target, to)) return true;
  if (from.layer === "contract" || from.layer === "sdk") return false;
  if (to.layer === "engine") {
    return from.layer !== "domain" && from.layer !== "ports";
  }
  return to.layer === "ports" && to.side === "out";
}

/** An outer file importing another outer one: bridges, contract, sdk, main. */
function outerMayImport(from: Place, to: Place): boolean {
  // Outside src/features/, only main (it wires the features) and contract (it
  // re-exports their page types) reach a feature's own files; everything else
  // goes through the bridge (ADR 0139, folded in from core-imports.test.ts).
  if (
    to.feature !== undefined &&
    from.feature === undefined &&
    !["main", "contract", "feature-index"].includes(from.layer)
  ) {
    return false;
  }
  if (to.layer === "adapter-bridge") {
    return ["main", "feature-index", "adapter-bridge"].includes(from.layer);
  }
  switch (from.layer) {
    case "contract":
      // Never an adapter or main (the shapes adapters build live here).
      return to.layer === "contract";
    case "sdk":
      return to.layer === "contract" || to.layer === "sdk";
    case "bridge":
      // Core imports these, so they may reach only what core may, plus the
      // feature list: never hono, SQLite or a feature's own files (ADR 0142
      // Decision 4; adapter slots live in adapter-types.ts).
      return to.layer === "bridge" || to.layer === "feature-index";
    default:
      return true; // main, feature index, adapter bridge
  }
}

/** Whether `file` may import `target`, both under src/. */
export function mayImport(
  from: Place,
  target: string,
  deps: string[],
): boolean {
  const to = classify(target);
  // Only main builds a use case (patterns.md, "Dependency injection"), and a
  // feature's module (its index.ts and the parts beside it) its own.
  if (target.endsWith(".use-case.ts") && from.layer !== "main") {
    const module =
      from.layer === "feature-index" &&
      from.feature !== undefined &&
      to.feature === from.feature;
    if (!module) return false;
  }
  // A feature's module reaches only its own files and its dependsOn's; the
  // feature list, which has no feature, reaches every module.
  if (
    from.layer === "feature-index" &&
    from.feature !== undefined &&
    to.feature !== undefined &&
    to.feature !== from.feature &&
    !deps.includes(to.feature)
  ) {
    return false;
  }
  // An entry point goes through an in port, never to an out port.
  if (
    from.layer === "adapters" &&
    from.side === "in" &&
    to.entityFirst &&
    to.layer === "ports" &&
    to.side === "out"
  ) {
    return false;
  }
  if (from.entityFirst) {
    if (from.layer === "adapters") return to.layer !== "main";
    return coreMayImport(from, target, to, deps);
  }
  if (to.entityFirst) return outsideMayImport(from, target, to, deps);
  return outerMayImport(from, to);
}

/** Whether a file at `from` may import the package or `node:` module `spec`. */
export function externalAllowed(from: Place, spec: string): boolean {
  if (isCore(from)) return PURE_EXTERNALS.has(spec);
  return [
    "adapters",
    "main",
    "adapter-bridge",
    "feature-index",
    "unplaced",
  ].includes(from.layer);
}

/** Calls and reads that make core code impure. */
export const BANNED_CALLS: [name: string, pattern: RegExp][] = [
  ["process.env", /\bprocess\.env\b/],
  ["Date.now()", /\bDate\.now\s*\(/],
  ["new Date()", /\bnew Date\(\s*\)/],
  ["performance.now()", /\bperformance\.now\s*\(/],
  ["setTimeout()", /\bsetTimeout\s*\(/],
  ["setInterval()", /\bsetInterval\s*\(/],
  ["Math.random()", /\bMath\.random\s*\(/],
];

/** The src/ files `file` imports, and the packages it names. */
export function imports(file: string, source: string) {
  return findSpecifiers(source).map(({ spec }) =>
    spec.startsWith(".")
      ? { target: posix.join(posix.dirname(file), spec) }
      : { external: spec },
  );
}
