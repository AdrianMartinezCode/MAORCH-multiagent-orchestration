// Where a file sits: its layer, read from its path.
export type Layer =
  | "domain"
  | "ports"
  | "commands"
  | "queries"
  | "engine"
  | "shared"
  | "adapters"
  | "contract"
  | "sdk"
  | "main"
  | "bridge"
  | "adapter-bridge"
  | "feature-index"
  | "unplaced";

export interface Place {
  layer: Layer;
  /** The feature id, for files under `src/features/<id>/`. */
  feature?: string;
  /** The adapter technology, for files under an `adapters/` folder. */
  tech?: string;
  /** Set for a file of an entity, of engine or shared, or of an adapter. */
  entityFirst?: true;
  /** The entity, for files under `src/core/<entity>/`. */
  entity?: string;
  /** `ports/in` or `ports/out`, `adapters/in` or `adapters/out`. */
  side?: "in" | "out";
  /** The folder under `commands/` or `queries/`. */
  useCase?: string;
}

/** The feature bridge: core may import these (ADR 0128, 0130, 0132). */
const BRIDGE = new Set([
  "src/features/registry.ts",
  "src/features/types.ts",
  "src/features/feature-deps.ts",
  "src/features/context.ts",
]);

/**
 * The adapter side of the feature contract (ADR 0142): the routes, migrations,
 * CLI and store slots and their lookup. Only adapters, `main` and the feature
 * entries may import them; core never does.
 */
const ADAPTER_BRIDGE = new Set([
  "src/features/adapter-types.ts",
  "src/features/adapter-registry.ts",
]);

/** The place of `rest`, a path inside an entity or a feature, if it has one. */
function entityShape(rest: string): Place | undefined {
  const m =
    /^(?:domain\/(?:model|errors)\/|ports\/(in|out)\/|(commands|queries)\/([^/]+)\/)/.exec(
      rest,
    );
  if (!m) return undefined;
  const [, side, kind, useCase] = m;
  if (side) {
    return { layer: "ports", side: side as "in" | "out", entityFirst: true };
  }
  if (kind && useCase) {
    return { layer: kind as Layer, useCase, entityFirst: true };
  }
  return { layer: "domain", entityFirst: true };
}

/** Where `file` (repo-relative, posix) sits; "unplaced" while it is in no layer. */
export function classify(file: string): Place {
  if (BRIDGE.has(file)) return { layer: "bridge" };
  if (ADAPTER_BRIDGE.has(file)) return { layer: "adapter-bridge" };
  // `domain` and `app` name no entity: they were the folders before entity-first.
  const inCore = /^src\/core\/(?!(?:domain|app)\/)([^/]+)\/(.+)$/.exec(file);
  if (inCore?.[1] && inCore[2]) {
    const [, entity, rest] = inCore;
    if (entity === "engine") {
      // A use case of the engine is a folder of its own, with its port beside it.
      const useCase = /^([^/]+)\/[^/]+\.(?:command|use-case|port)\.ts$/.exec(
        rest,
      )?.[1];
      return {
        layer: entity,
        entityFirst: true,
        ...(useCase !== undefined && { useCase }),
      };
    }
    if (entity === "shared") return { layer: entity, entityFirst: true };
    const place = entityShape(rest);
    return place ? { ...place, entity } : { layer: "unplaced" };
  }
  const inFeature = /^src\/features\/([^/]+)\/(.+)$/.exec(file);
  if (inFeature?.[1] && inFeature[2]) {
    const [, feature, rest] = inFeature;
    const adapter = /^adapters\/(in|out)\/([^/]+)\//.exec(rest);
    if (adapter?.[1] && adapter[2]) {
      const side = adapter[1] as "in" | "out";
      const tech = adapter[2];
      return { layer: "adapters", feature, side, tech, entityFirst: true };
    }
    const place = entityShape(rest);
    if (place) return { ...place, feature };
    if (rest === "index.ts" || /^[a-z-]+\.module\.ts$/.test(rest)) {
      return { layer: "feature-index", feature };
    }
    return { layer: "unplaced" };
  }
  const sided = /^src\/adapters\/(in|out)\/(?:([^/]+)\/)?/.exec(file);
  if (sided?.[1]) {
    const side = sided[1] as "in" | "out";
    const tech = sided[2];
    return tech
      ? { layer: "adapters", side, tech, entityFirst: true }
      : { layer: "unplaced" };
  }
  // The one-line entry `tsx src/cli.ts` runs (package.json, the systemd unit).
  if (file === "src/cli.ts") return { layer: "main" };
  const top = /^src\/(contract|sdk|main)\//.exec(file);
  if (top?.[1]) return { layer: top[1] as Layer };
  return { layer: "unplaced" };
}

/** Core, as opposed to an adapter. */
export const isCore = (p: Place) => p.entityFirst && p.layer !== "adapters";

export const isOutPort = (place: Place) =>
  place.layer === "ports" && place.side === "out";

/**
 * The two registries written as exceptions in docs/standards/components.md:
 * evals runs work of its own beyond a call, and feedback reviews a note after
 * its call has answered.
 */
export const REGISTRIES_OUTSIDE_ENGINE = [
  "src/features/evals/commands/start-eval-run/eval-run.registry.ts",
  "src/features/feedback/commands/review-note/note-review.registry.ts",
];
