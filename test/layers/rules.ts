// The layer and naming rules, as pure functions over file paths and sources.
// Used by test/layers.test.ts and scripts/layers-legacy-prune.ts.
//
// Two layouts exist while src/ migrates (ADR 0206, docs/plan/entity-first):
//
// - Entity-first (docs/standards): core/<entity>/{domain/{model,errors},
//   ports/{in,out},commands/<use-case>,queries/<use-case>}, core/engine,
//   core/shared, features/<id>/ with the same shape plus
//   adapters/{in,out}/<tech>, and adapters/{in,out}/<tech>. The import table of
//   layout.md and the names of components.md apply.
// - Legacy (ADR 0142): core/domain, core/app, ports, adapters/<tech> and
//   features/<id>/{domain,app,ports,adapters}. Today's rules apply. The files
//   are listed in test/layers-legacy.json and the folders in LEGACY_ROOTS; both
//   only shrink.
//
// Between the two, while the migration runs:
//
// - Legacy core (domain, app, ports, a feature's legacy domain/app/ports) and
//   the two feature bridges may import a migrated entity's public files
//   (domain/, ports/in/, *.command.ts, *.query.ts), its ports/out and shared.
//   All but legacy domain and ports may import engine too.
// - Legacy adapters may import any new file, as adapters may, except that an
//   entry point (adapters/in) never imports a migrated ports/out.
// - contract and sdk may import public files and shared, never ports/out.
// - Migrated core may import legacy core/domain and ports (and its own or a
//   dependsOn feature's legacy domain and ports). It may import legacy app only
//   and another entity's ports/out for the pairs in LEGACY_APP_IMPORTS, which
//   only shrinks.
// - Migrated commands, queries and engine may import the feature bridge.
// - A migrated domain/ imports no port: nothing from src/ports/ or from a
//   ports/ folder. A domain rule takes data the caller has read
//   (patterns.md).
// - No file but main imports a *.use-case.ts, except a feature's index.ts, its
//   module, which may import its own.
// - An entry point in adapters/in/<tech>/<entity>/ imports no store, and sits
//   in the folder of the entity that owns it, as far as its file name says.
// - A *.use-case.ts class implements a …Port, a port in ports/in extends
//   UseCase of a command or a query, and every use case has a test
//   (test/core/<entity>/<use-case>.test.ts).
// - A moved adapter keeps its old names until its entity's epic renames them:
//   test/layers-old-names.json lists them per file, with any other violation
//   waiting for a later epic, and only shrinks. cancel-task.route.ts imports
//   the store until E7.
import { posix } from "node:path";
import { findSpecifiers, maskComments } from "../../scripts/lib/specifiers.ts";

export type Layer =
  | "domain"
  | "ports"
  | "app"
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
  /** Set for a file in the entity-first layout. */
  entityFirst?: true;
  /** The entity, for files under `src/core/<entity>/`. */
  entity?: string;
  /** `ports/in` or `ports/out`, `adapters/in` or `adapters/out`. */
  side?: "in" | "out";
  /** The folder under `commands/` or `queries/`. */
  useCase?: string;
}

/** The kinds of out port: the table of docs/standards/components.md. */
export const PORT_KINDS: readonly string[] = [
  "Repository",
  "Reader",
  "Queue",
  "Publisher",
  "Gateway",
  "Runner",
  "Policy",
  "Log",
  "UnitOfWork",
  "Clock",
  "Generator",
  "Factory",
];

/** Entities whose singular name ends in one `s`. */
const PLURAL_ENTITIES = ["metrics"];

/**
 * The folders that still hold legacy files. Remove one when its last file
 * moves (the test fails on an empty one); never add one.
 */
export const LEGACY_ROOTS: readonly string[] = [
  "src/core/domain",
  "src/core/app",
  "src/ports",
  "src/features/evals/app",
  "src/features/evals/domain",
  "src/features/evals/ports",
  "src/features/feedback/app",
  "src/features/feedback/domain",
  "src/features/feedback/ports",
  "src/features/memory/app",
  "src/features/memory/domain",
  "src/features/memory/ports",
  "src/features/plans/app",
  "src/features/plans/ports",
  "src/features/plugins/app",
  "src/features/plugins/domain",
  "src/features/plugins/ports",
  "src/features/questions/app",
  "src/features/workflows/app",
];

export type AppPair = readonly [from: string, to: string];

/**
 * What migrated core still imports and should not, one `[from, to]` per import:
 * legacy app files, and a repository of another entity (a use case asks that
 * entity's in port instead). Add one only while a slice needs it; the test fails on a pair no
 * import uses.
 */
export const LEGACY_APP_IMPORTS: readonly AppPair[] = [
  // What ends a thread and what it dismissed stay in core/app/dismiss.ts until
  // E3 (approvals) and E5 (questions) move them; those epics remove these.
  [
    "src/core/task/domain/model/task-change.ts",
    "src/core/app/dismiss.ts", // the CancelledThread type only
  ],
  [
    "src/core/task/commands/cancel-subtasks/cancel-subtasks.use-case.ts",
    "src/core/app/dismiss.ts",
  ],
  [
    "src/core/task/commands/apply-task-changes/apply-task-changes.use-case.ts",
    "src/core/app/dismiss.ts",
  ],
  [
    "src/core/task/commands/fail-task/fail-task.use-case.ts",
    "src/core/app/dismiss.ts",
  ],
  [
    "src/core/task/commands/fail-task-run/fail-task-run.use-case.ts",
    "src/core/app/dismiss.ts",
  ],
  [
    "src/core/task/commands/change-tasks/change-tasks.use-case.ts",
    "src/core/app/dismiss.ts", // emitCancelled
  ],
  // Tasks read and dismiss what waits on the human through its repositories;
  // E3's slices 2 to 4 give them in ports and remove these.
  [
    "src/core/task/commands/apply-task-changes/apply-task-changes.use-case.ts",
    "src/core/approval/ports/out/approval.repository.ts",
  ],
  [
    "src/core/task/commands/apply-task-changes/apply-task-changes.use-case.ts",
    "src/core/question/ports/out/question.repository.ts",
  ],
  [
    "src/core/task/commands/cancel-subtasks/cancel-subtasks.use-case.ts",
    "src/core/approval/ports/out/approval.repository.ts",
  ],
  [
    "src/core/task/commands/cancel-subtasks/cancel-subtasks.use-case.ts",
    "src/core/question/ports/out/question.repository.ts",
  ],
  [
    "src/core/task/commands/fail-task/fail-task.use-case.ts",
    "src/core/approval/ports/out/approval.repository.ts",
  ],
  [
    "src/core/task/commands/fail-task/fail-task.use-case.ts",
    "src/core/question/ports/out/question.repository.ts",
  ],
  [
    "src/core/task/commands/settle-task-run/settle-task-run.use-case.ts",
    "src/core/approval/ports/out/approval.repository.ts",
  ],
  [
    "src/core/task/commands/settle-task-run/settle-task-run.use-case.ts",
    "src/core/question/ports/out/question.repository.ts",
  ],
  [
    "src/core/task/queries/check-task-action/check-task-action.use-case.ts",
    "src/core/approval/ports/out/approval.repository.ts",
  ],
  [
    "src/core/task/queries/check-task-action/check-task-action.use-case.ts",
    "src/core/question/ports/out/question.repository.ts",
  ],
  [
    "src/core/task/queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.use-case.ts",
    "src/core/approval/ports/out/approval.repository.ts",
  ],
  [
    "src/core/task/queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.use-case.ts",
    "src/core/question/ports/out/question.repository.ts",
  ],
  // The running turns stay in core/app/cancel.ts until E7 (engine) moves them.
  [
    "src/core/task/commands/change-tasks/change-tasks.use-case.ts",
    "src/core/app/cancel.ts", // the CancelRegistry type only
  ],
  // The turn's task tools run on today's chain and read its context; E6
  // removes these two.
  ["src/core/engine/task-tools/execute-task.ts", "src/core/app/chain/types.ts"],
  ["src/core/engine/task-tools/prepare-task.ts", "src/core/app/chain/types.ts"],
  // The gate runs today's chain until E6 replaces it with a policy and a log;
  // E6 removes these three.
  [
    "src/core/gate/commands/authorize-action/authorize-action.use-case.ts",
    "src/core/app/chain/run.ts",
  ],
  [
    "src/core/gate/commands/authorize-action/authorize-action.use-case.ts",
    "src/core/app/chain/task-steps.ts",
  ],
  [
    "src/core/gate/commands/authorize-action/authorize-action.use-case.ts",
    "src/core/app/chain/types.ts",
  ],
];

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

/** The place of `rest`, a path inside an entity or a feature, if it is new. */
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
  if (file === "src/features/list.ts") return { layer: "feature-index" };
  if (file.startsWith("src/core/domain/")) return { layer: "domain" };
  if (file.startsWith("src/core/app/")) return { layer: "app" };
  if (file.startsWith("src/ports/")) return { layer: "ports" };
  const inCore = /^src\/core\/([^/]+)\/(.+)$/.exec(file);
  if (inCore?.[1] && inCore[2]) {
    const [, entity, rest] = inCore;
    if (entity === "shared" || entity === "engine") {
      return { layer: entity, entityFirst: true };
    }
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
    const legacy = /^(domain|ports|app|adapters)\//.exec(rest)?.[1];
    if (legacy) return { layer: legacy as Layer, feature };
    if (rest === "index.ts") return { layer: "feature-index", feature };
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
  const tech = /^src\/adapters\/([^/]+)\//.exec(file);
  if (tech?.[1]) return { layer: "adapters", tech: tech[1] };
  // The one-line entry `tsx src/cli.ts` runs (package.json, the systemd unit).
  if (file === "src/cli.ts") return { layer: "main" };
  const top = /^src\/(contract|sdk|main)\//.exec(file);
  if (top?.[1]) return { layer: top[1] as Layer };
  return { layer: "unplaced" };
}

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

/** A migrated entity's public files (layout.md). */
function isPublic(file: string, place: Place): boolean {
  if (place.layer === "domain") return true;
  if (place.layer === "ports") return place.side === "in";
  if (place.layer !== "commands" && place.layer !== "queries") return false;
  return /\.(command|query)\.ts$/.test(file);
}

const isOutPort = (place: Place) =>
  place.layer === "ports" && place.side === "out";

/** Migrated core (not an adapter): the import table of layout.md. */
function coreMayImport(
  file: string,
  from: Place,
  target: string,
  to: Place,
  deps: string[],
  pairs: readonly AppPair[],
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
  const listed = () => pairs.some(([f, t]) => f === file && t === target);
  if (!to.entityFirst) {
    if (to.layer === "domain" || to.layer === "ports") return true;
    return to.layer === "app" && listed();
  }
  if (to.layer === "shared") return true;
  const own = to.entity === from.entity && to.feature === from.feature;
  switch (from.layer) {
    case "shared":
      return to.layer === "domain" && !to.feature;
    case "domain":
      return to.layer === "domain";
    case "ports":
      return (
        to.layer === "domain" || (own && /\.(command|query)\.ts$/.test(target))
      );
    case "commands":
    case "queries":
      return (
        isPublic(target, to) ||
        (own &&
          (to.layer === "ports" ||
            (to.layer === from.layer && to.useCase === from.useCase))) ||
        (isOutPort(to) && listed())
      );
    case "engine":
      return to.layer === "engine" || isPublic(target, to) || isOutPort(to);
    default:
      return false;
  }
}

/** A legacy or outer file importing a migrated one. */
function outsideMayImport(
  from: Place,
  target: string,
  to: Place,
  deps: string[],
): boolean {
  if (from.layer === "main") return true;
  // As in the legacy rules: outside features, only contract, adapters' own
  // feature and the feature entries reach a feature's files.
  if (
    to.feature !== undefined &&
    from.feature === undefined &&
    !["contract", "feature-index"].includes(from.layer)
  ) {
    return false;
  }
  if (from.layer === "adapters" || from.layer === "feature-index") return true;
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

/** A legacy or outer file importing another: the table of ADR 0142. */
function legacyMayImport(from: Place, to: Place, deps: string[]): boolean {
  const coreDomain = to.layer === "domain" && !to.feature;
  const corePorts = to.layer === "ports" && !to.feature;
  const own = (...layers: Layer[]) =>
    from.feature !== undefined &&
    to.feature === from.feature &&
    layers.includes(to.layer);
  const dep = (...layers: Layer[]) =>
    to.feature !== undefined &&
    deps.includes(to.feature) &&
    layers.includes(to.layer);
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
    return ["adapters", "main", "feature-index", "adapter-bridge"].includes(
      from.layer,
    );
  }
  switch (from.layer) {
    case "domain":
      return coreDomain || own("domain");
    case "ports":
      return coreDomain || corePorts || own("domain", "ports");
    case "app":
      return (
        coreDomain ||
        corePorts ||
        (to.layer === "app" && !to.feature) ||
        to.layer === "bridge" ||
        own("domain", "ports", "app") ||
        // A feature's app may use the app of a feature it names in dependsOn,
        // as core/app files use each other (feedback uses memory's notes).
        dep("domain", "ports", "app")
      );
    case "contract":
      // The page's types, re-exported from where the server defines them;
      // never from an adapter or main (the shapes adapters build live here).
      return ["domain", "ports", "app", "contract"].includes(to.layer);
    case "sdk":
      return (
        coreDomain || corePorts || to.layer === "contract" || to.layer === "sdk"
      );
    case "adapters":
      // Adapters may use each other (the HTTP app reads definitions, a feature's
      // CLI command extends the CLI's): that coupling stays outside the core.
      // Only main, the composition root, is out of reach (ADR 0142).
      return to.layer !== "main";
    case "bridge":
      // Core imports these, so they may reach only what core may, plus the
      // feature list: never hono, SQLite or a feature's own files (ADR 0142
      // Decision 4; adapter slots live in adapter-types.ts).
      return (
        coreDomain ||
        corePorts ||
        (to.layer === "app" && !to.feature) ||
        to.layer === "bridge" ||
        to.layer === "feature-index"
      );
    default:
      return true; // main, feature index, unplaced
  }
}

/** Whether `file` may import `target`, both under src/. */
function mayImport(
  file: string,
  from: Place,
  target: string,
  deps: string[],
  pairs: readonly AppPair[],
): boolean {
  const to = classify(target);
  // Only main builds a use case (patterns.md, "Dependency injection"), and a
  // feature's module (its index.ts) its own.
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
  // An entry point goes through an in port, never to a migrated out port.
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
    return coreMayImport(file, from, target, to, deps, pairs);
  }
  if (to.entityFirst) return outsideMayImport(from, target, to, deps);
  return legacyMayImport(from, to, deps);
}

/** Migrated core, as opposed to a migrated adapter. */
const isNewCore = (p: Place) => p.entityFirst && p.layer !== "adapters";
const isLegacyPure = (p: Place) =>
  !p.entityFirst && (p.layer === "domain" || p.layer === "app");

/** Whether a file at `from` may import the package or `node:` module `spec`. */
function externalAllowed(from: Place, spec: string): boolean {
  if (isNewCore(from) || isLegacyPure(from)) return PURE_EXTERNALS.has(spec);
  return [
    "adapters",
    "main",
    "adapter-bridge",
    "feature-index",
    "unplaced",
  ].includes(from.layer);
}

/** Calls and reads that make core code impure. */
const BANNED_CALLS: [name: string, pattern: RegExp][] = [
  ["process.env", /\bprocess\.env\b/],
  ["Date.now()", /\bDate\.now\s*\(/],
  ["new Date()", /\bnew Date\(\s*\)/],
  ["performance.now()", /\bperformance\.now\s*\(/],
  ["setTimeout()", /\bsetTimeout\s*\(/],
  ["setInterval()", /\bsetInterval\s*\(/],
  ["Math.random()", /\bMath\.random\s*\(/],
];

/** Words components.md forbids; `service` is fine in `DomainService`. */
const BANNED_WORDS = [
  "starter",
  "manager",
  "helper",
  "util",
  "processor",
  "handler",
  "store",
  "impl",
  "service",
];

const DECLARATION =
  /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(class|interface|type|enum|function|const)\s+([A-Za-z_$][\w$]*)/gm;

/** An exported class, an anonymous default one included. */
const EXPORTED_CLASS =
  /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?class\b/m;

const kebab = (name: string) =>
  name.replace(/(?<=[a-z])(?=[A-Z])/g, "-").toLowerCase();
const pascal = (name: string) =>
  name
    .split(/[.-]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("");
const camel = (name: string) => {
  const p = pascal(name);
  return p.charAt(0).toLowerCase() + p.slice(1);
};
/** The lower-case words of a kebab, dotted, camel or Pascal name. */
const words = (name: string) =>
  name
    .split(/[^A-Za-z0-9]+|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());

const PORT_SUFFIXES = PORT_KINDS.map(kebab);
/** Out ports whose whole file name is the kind (layout.md, "File names"). */
const BARE_PORTS = ["unit-of-work", "clock"];

/** The folder requirement `file` does not meet, if any. */
function folderNeeds(
  file: string,
  place: Place,
  name: string,
  suffix: string | undefined,
): string | undefined {
  if (place.layer === "ports" && place.side === "in") {
    return suffix === "port" ? undefined : "port";
  }
  if (place.layer === "ports") {
    const ok = suffix
      ? PORT_SUFFIXES.includes(suffix)
      : BARE_PORTS.includes(name);
    return ok ? undefined : "port kind";
  }
  if (place.layer === "domain" && file.includes("/domain/errors/")) {
    return suffix === "error" ? undefined : "error";
  }
  if (place.layer === "domain") {
    return !suffix || suffix === "domain-service" ? undefined : "no suffix";
  }
  if (
    place.useCase &&
    ["command", "query", "use-case"].includes(suffix ?? "") &&
    name !== `${place.useCase}.${suffix}`
  ) {
    return place.useCase;
  }
  return undefined;
}

/** Whether a file with this dot suffix belongs at `place`. */
function suffixFits(suffix: string, place: Place): boolean {
  const { layer, side } = place;
  if (PORT_SUFFIXES.includes(suffix)) {
    return (
      (layer === "ports" && side === "out") ||
      (layer === "adapters" && side === "out") ||
      layer === "shared" ||
      layer === "engine"
    );
  }
  switch (suffix) {
    case "command":
      return layer === "commands";
    case "query":
      return layer === "queries";
    case "use-case":
      return layer === "commands" || layer === "queries";
    case "port":
      return layer === "ports" && side === "in";
    case "error":
      return layer === "domain" || layer === "shared";
    // The tools of a turn answer with the same shapes as the MCP tools.
    case "response":
      return layer === "engine" || (layer === "adapters" && side === "in");
    case "args":
    case "request":
    case "route":
    case "routes":
    case "tool":
    case "tools":
    case "cli":
      return layer === "adapters" && side === "in";
    case "mapper":
      return layer === "adapters";
    case "process":
      return layer === "engine";
    case "domain-service":
      return layer === "domain";
    case "module":
      return layer === "main";
    default:
      return false;
  }
}

/** The export a file must have: its name and the declarations that count. */
function requiredExport(
  name: string,
  suffix: string | undefined,
): [name: string, declarations: string[]] | undefined {
  const type = ["class", "interface"];
  if (!suffix) {
    return BARE_PORTS.includes(name) ? [pascal(name), type] : undefined;
  }
  if (suffix === "module") return [camel(name), ["function", "const"]];
  if (suffix === "response") return [pascal(name), [...type, "type"]];
  const typed = [
    "command",
    "query",
    "use-case",
    "port",
    "error",
    "request",
    "process",
    "domain-service",
    ...PORT_SUFFIXES,
  ];
  // Entry points and mappers export functions: no name to check.
  return typed.includes(suffix) ? [pascal(name), type] : undefined;
}

/**
 * The technologies an out port may not name: one per out adapter folder.
 * `memory` is also what the memory feature stores, so a port may say it.
 */
function technologies(files: Record<string, string>): string[] {
  const folders = Object.keys(files).flatMap(
    (file) => /^src\/adapters\/out\/([^/]+)\//.exec(file)?.[1] ?? [],
  );
  return [...new Set([...folders, "prolog"])].filter((t) => t !== "memory");
}

/** Whether a run of words in `name` spells `word` (`OpenAi`, `SQLite`). */
function spells(name: string, word: string): boolean {
  const parts = words(name);
  const wanted = word.replaceAll("-", "");
  return parts.some((_, i) =>
    parts
      .slice(i)
      .some((_, n) => parts.slice(i, i + n + 1).join("") === wanted),
  );
}

/**
 * What the heading of a use case or of an in port does not say: which port it
 * is, and that the port takes a command or a query.
 */
function missingContract(
  code: string,
  suffix: string | undefined,
  name: string,
): [kind: string, needs: string] | undefined {
  if (suffix === "use-case") {
    const says = `\\bclass\\s+${name}\\b[^{]*\\bimplements\\b[^{]*Port\\b`;
    return new RegExp(says).test(code) ? undefined : ["implements", "Port"];
  }
  if (suffix === "port") {
    const says = `\\binterface\\s+${name}\\b[^{]*\\bextends\\b[^{]*\\bUseCase<\\s*\\w*(Command|Query)\\s*,`;
    return new RegExp(says).test(code) ? undefined : ["extends", "UseCase"];
  }
  return undefined;
}

/** An entry point of an entity: `adapters/in/<tech>/<entity>/`. */
const ENTITY_FOLDER = /^src\/adapters\/in\/[^/]+\/([^/]+)\//;
/** The kinds of file that are entry points (layout.md, "File names"). */
const ENTRY_KIND = /\.(route|routes|tool|tools|cli)$/;
/** Every repository at once: an entry point asks an in port instead. */
const STORE_PORT = "src/ports/store/store.ts";

/** The entities of src/core, and those that have each use case. */
type Entities = {
  names: Set<string>;
  useCases: Map<string, Set<string>>;
};

function entitiesOf(files: Record<string, string>): Entities {
  const out: Entities = { names: new Set(), useCases: new Map() };
  for (const file of Object.keys(files)) {
    const { entity, useCase } = classify(file);
    if (!entity) continue;
    out.names.add(entity);
    if (!useCase) continue;
    const having = out.useCases.get(useCase) ?? new Set();
    out.useCases.set(useCase, having.add(entity));
  }
  return out;
}

/**
 * The entities an entry point called `name` may belong to: those with a use case
 * of that name, else the one whose name is a word of it. None when the name does
 * not say: it names no entity, or several.
 */
function ownersOf(name: string, { names, useCases }: Entities): string[] {
  const used = useCases.get(name);
  if (used) return [...used];
  const named = [...names].filter(
    (entity) => spells(name, entity) || spells(name, `${entity}s`),
  );
  return named.length === 1 ? named : [];
}

/** An entry point in the folder of an entity that does not own it. */
function entityViolations(file: string, entities: Entities): string[] {
  const folder = ENTITY_FOLDER.exec(file)?.[1];
  const name = posix.basename(file, ".ts");
  if (!folder || !ENTRY_KIND.test(name)) return [];
  const owners = ownersOf(name.replace(ENTRY_KIND, ""), entities);
  if (owners.length === 0 || owners.includes(folder)) return [];
  return [`entity: ${file} -> ${owners.join(", ")}`];
}

/** Suffix, folder, export name, contract and banned words of a migrated file. */
function namingViolations(
  file: string,
  place: Place,
  source: string,
  techs: readonly string[],
): string[] {
  const name = posix.basename(file, ".ts");
  const dot = name.lastIndexOf(".");
  const suffix = dot < 0 ? undefined : name.slice(dot + 1);
  const code = maskComments(source);
  const declared = [...code.matchAll(DECLARATION)].map(
    (m) => [m[1] ?? "", m[2] ?? ""] as const,
  );
  const out: string[] = [];

  const { entity } = place;
  if (entity && /[^s]s$/.test(entity) && !PLURAL_ENTITIES.includes(entity)) {
    out.push(`folder: ${file} -> singular`);
  }
  const needs = folderNeeds(file, place, name, suffix);
  // A class there is a building block, so its file says which kind.
  const kindless =
    !suffix &&
    ["commands", "queries", "engine"].includes(place.layer) &&
    EXPORTED_CLASS.test(code);
  if (kindless) {
    out.push(`suffix: ${file} -> none`);
  } else if (needs) {
    out.push(`folder: ${file} -> ${needs}`);
  } else if (suffix && !suffixFits(suffix, place)) {
    out.push(`suffix: ${file} -> ${suffix}`);
  } else {
    const required = requiredExport(name, suffix);
    if (required) {
      const [wanted, kinds] = required;
      if (!declared.some(([k, n]) => n === wanted && kinds.includes(k))) {
        out.push(`naming: ${file} -> ${wanted}`);
      } else {
        const missing = missingContract(code, suffix, wanted);
        if (missing) out.push(`${missing[0]}: ${file} -> ${missing[1]}`);
      }
    }
  }

  const types = declared.filter(
    ([kind]) => kind !== "function" && kind !== "const",
  );
  const folders = file.split("/").slice(1, -1);
  for (const candidate of [...folders, name, ...types.map(([, n]) => n)]) {
    const parts = words(candidate);
    for (const [i, part] of parts.entries()) {
      const word = BANNED_WORDS.find((w) => part === w || part === `${w}s`);
      if (!word || (word === "service" && parts[i - 1] === "domain")) continue;
      out.push(`banned: ${file} -> ${word}`);
    }
  }
  if (types.some(([, n]) => /^I[A-Z][a-z]/.test(n))) {
    out.push(`banned: ${file} -> I prefix`);
  }
  if (place.layer === "ports" && place.side === "out") {
    const names = [name, ...types.map(([, n]) => n)];
    for (const tech of techs) {
      if (names.some((n) => spells(n, tech))) {
        out.push(`banned: ${file} -> ${tech}`);
      }
    }
  }
  return out;
}

/** The src/ files `file` imports, and the packages it names. */
function imports(file: string, source: string) {
  return findSpecifiers(source).map(({ spec }) =>
    spec.startsWith(".")
      ? { target: posix.join(posix.dirname(file), spec) }
      : { external: spec },
  );
}

function srcViolations(
  file: string,
  source: string,
  deps: Map<string, string[]>,
  pairs: readonly AppPair[],
  techs: readonly string[],
): string[] {
  const from = classify(file);
  if (from.layer === "unplaced") return [`unplaced: ${file}`];
  const out: string[] = [];
  const mine = (from.feature && deps.get(from.feature)) || [];
  for (const { target, external } of imports(file, source)) {
    if (target !== undefined) {
      if (!mayImport(file, from, target, mine, pairs)) {
        out.push(`import: ${file} -> ${target}`);
      }
      if (target === STORE_PORT && ENTITY_FOLDER.test(file)) {
        out.push(`store: ${file} -> ${target}`);
      }
    } else if (!externalAllowed(from, external)) {
      out.push(`external: ${file} -> ${external}`);
    }
  }
  if (isNewCore(from) || isLegacyPure(from)) {
    const code = maskComments(source);
    for (const [name, pattern] of BANNED_CALLS) {
      if (pattern.test(code)) out.push(`call: ${file} -> ${name}`);
    }
  }
  // main is not migrated file by file; only its new modules are named here.
  if (from.entityFirst || /^src\/main\/.*\.module\.ts$/.test(file)) {
    out.push(...namingViolations(file, from, source, techs));
  }
  return out;
}

/** The page imports only `src/contract/` from the server tree. */
function webViolations(file: string, source: string): string[] {
  const out: string[] = [];
  for (const { target } of imports(file, source)) {
    if (target?.startsWith("src/") && !target.startsWith("src/contract/")) {
      out.push(`web: ${file} -> ${target}`);
    }
  }
  return out;
}

/** Every violation in `files` (repo-relative path to source), sorted, one line each. */
export function findViolations(
  files: Record<string, string>,
  pairs: readonly AppPair[] = LEGACY_APP_IMPORTS,
): string[] {
  const deps = featureDeps(files);
  const techs = technologies(files);
  const entities = entitiesOf(files);
  const out = new Set<string>();
  for (const [file, source] of Object.entries(files)) {
    const found = file.startsWith("web/src/")
      ? webViolations(file, source)
      : [
          ...srcViolations(file, source, deps, pairs, techs),
          ...entityViolations(file, entities),
        ];
    for (const v of found) out.add(v);
  }
  return [...out].sort();
}

/** The use cases with no `test/core/<entity>/<use-case>.test.ts` in `tests`. */
export function missingTests(
  files: Record<string, string>,
  tests: readonly string[],
): string[] {
  const written = new Set(tests);
  const out = Object.keys(files).flatMap((file) => {
    const { entity, feature, useCase } = classify(file);
    if (!useCase || !file.endsWith(".use-case.ts")) return [];
    const test = `test/core/${entity ?? feature}/${useCase}.test.ts`;
    return written.has(test) ? [] : [`untested: ${file} -> ${test}`];
  });
  return out.sort();
}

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
  "entity",
  "implements",
  "extends",
];

const oldName = (kind: string, file: string, detail: string) =>
  `${kind}: ${file} -> ${detail}`;

/** The violation line `entry` of `file` allows; none for another kind. */
function allowedLine(file: string, entry: string): string | undefined {
  const [, kind, detail] = /^([^:]+): (.+)$/.exec(entry) ?? [];
  return kind && detail && LISTABLE_KINDS.includes(kind)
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

/** The files of `files` that are in the legacy layout. */
function legacyFiles(files: Record<string, string>): Set<string> {
  const layers: Layer[] = ["domain", "app", "ports", "adapters"];
  return new Set(
    Object.keys(files).filter((file) => {
      if (!file.startsWith("src/")) return false;
      const place = classify(file);
      return !place.entityFirst && layers.includes(place.layer);
    }),
  );
}

/** How the legacy files differ from their list and their roots. */
export function legacyViolations(
  files: Record<string, string>,
  listed: readonly string[],
  roots: readonly string[] = LEGACY_ROOTS,
): string[] {
  const legacy = legacyFiles(files);
  const known = new Set(listed);
  const out: string[] = [];
  for (const file of legacy) {
    if (!known.has(file)) out.push(`legacy-new: ${file}`);
    if (!roots.some((root) => file.startsWith(`${root}/`))) {
      out.push(`legacy-root-missing: ${file}`);
    }
  }
  for (const file of known) {
    if (!legacy.has(file)) out.push(`legacy-gone: ${file}`);
  }
  for (const root of roots) {
    if (![...legacy].some((file) => file.startsWith(`${root}/`))) {
      out.push(`legacy-root-empty: ${root}`);
    }
  }
  return out.sort();
}

/** The pairs that no import of a migrated core file uses. */
export function stalePairs(
  files: Record<string, string>,
  pairs: readonly AppPair[] = LEGACY_APP_IMPORTS,
): string[] {
  const used = ([from, to]: AppPair) => {
    const place = classify(from);
    const app = classify(to);
    return (
      isNewCore(place) &&
      (app.layer === "app" ||
        (isOutPort(app) && app.entity !== place.entity)) &&
      imports(from, files[from] ?? "").some(({ target }) => target === to)
    );
  };
  return pairs
    .filter((pair) => !used(pair))
    .map(([from, to]) => `stale-pair: ${from} -> ${to}`)
    .sort();
}

/** `listed` without the entries that are no longer legacy files. */
export function pruneLegacy(
  files: Record<string, string>,
  listed: readonly string[],
): string[] {
  const legacy = legacyFiles(files);
  return listed.filter((file) => legacy.has(file));
}
