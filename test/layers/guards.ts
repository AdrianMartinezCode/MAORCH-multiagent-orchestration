// Who may import what beyond the layer table, and which entity's folder an entry
// point sits in.
import { posix } from "node:path";
import { spells } from "./naming.ts";
import { classify } from "./places.ts";

/** An entry point of an entity: `adapters/in/<tech>/<entity>/`. */
export const ENTITY_FOLDER = /^src\/adapters\/in\/[^/]+\/([^/]+)\//;
/** The kinds of file that are entry points (layout.md, "File names"). */
const ENTRY_KIND = /\.(route|routes|tool|tools|cli)$/;
/** Every repository at once: an entry point asks an in port instead. */
export const STORE_PORT = "src/main/repositories.ts";

/** The tools an outside session calls. */
export const OUTSIDE_TOOLS = "src/adapters/in/mcp/";

/** What answers a question as the human (ADR 0144): the port, command and use case. */
export const HUMAN_ANSWER =
  /^src\/core\/question\/(?:ports\/in|commands)\/(?:answer-question|confirm-answer)[./]/;

/** What changes an outside caller, its grant or trust: port, command and use case. */
export const CALLER_CHANGE =
  /^src\/core\/external-caller\/(?:ports\/in|commands)\/(grant-approvals|trust-answers|add-external-caller|remove-external-caller)[./]/;

/** Who may import one: the human's CLI, and `main`, which wires it. */
export const CHANGES_CALLERS = /^src\/(?:main|adapters\/in\/cli)\//;

/** An implementation of an out port that reads or writes an entity. */
export const REPOSITORY =
  /^src\/(?:features\/[^/]+\/)?adapters\/out\/.*\.(?:repository|reader|gateway|queue)\.ts$/;

/** Who may import one: `main` builds it, its neighbours in adapters/out reuse it. */
export const BUILDS_REPOSITORIES =
  /^src\/(?:main\/|(?:features\/[^/]+\/)?adapters\/out\/|features\/[^/]+\/(?:index|[a-z-]+\.module)\.ts$)/;

/** The entities of src/core, and those that have each use case. */
type Entities = {
  names: Set<string>;
  useCases: Map<string, Set<string>>;
};

export function entitiesOf(files: Record<string, string>): Entities {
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
export function entityViolations(file: string, entities: Entities): string[] {
  const folder = ENTITY_FOLDER.exec(file)?.[1];
  const name = posix.basename(file, ".ts");
  if (!folder || !ENTRY_KIND.test(name)) return [];
  const owners = ownersOf(name.replace(ENTRY_KIND, ""), entities);
  if (owners.length === 0 || owners.includes(folder)) return [];
  return [`entity: ${file} -> ${owners.join(", ")}`];
}
