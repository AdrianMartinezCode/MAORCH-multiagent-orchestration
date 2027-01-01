// The layer and naming rules, as pure functions over file paths and sources.
// Used by test/layers.test.ts and scripts/layers-legacy-prune.ts.
//
// There is one layout, entity-first (ADR 0206, docs/standards):
// core/<entity>/{domain/{model,errors},ports/{in,out},commands/<use-case>,
// queries/<use-case>}, core/engine, core/shared, features/<id>/ with the same
// shape plus adapters/{in,out}/<tech>, and adapters/{in,out}/<tech>. The import
// table of layout.md and the names of components.md apply. A file in any other
// place, a folder of the layout before it included (core/domain, core/app,
// ports, adapters/<tech>, a feature's app/), is unplaced.
//
// - The two feature bridges may import an entity's public files (domain/,
//   ports/in/, *.command.ts, *.query.ts), its ports/out, engine and shared.
// - contract and sdk may import public files and shared, never ports/out.
// - Commands, queries and engine may import the feature bridge.
// - A domain/ imports no port: nothing from a ports/ folder. A domain rule takes
//   data the caller has read (patterns.md).
// - No file but main imports a *.use-case.ts, except a feature's index.ts, its
//   module, which may import its own.
// - An entry point in adapters/in/<tech>/<entity>/ imports no store, and sits
//   in the folder of the entity that owns it, as far as its file name says.
// - No file under adapters/in/mcp/ imports answer-question or confirm-answer:
//   an outside session only relays an answer (ADR 0144).
// - Only adapters/in/cli/ and main import grant-approvals, trust-answers,
//   add-external-caller or remove-external-caller: nothing else changes who an
//   outside caller is or what it may do (ADR 0093, 0146).
// - Only main and adapters/out import a repository, reader or gateway of
//   adapters/out: everything else asks a query.
// - A *.use-case.ts class implements a …Port, a port in ports/in extends
//   UseCase of a command or a query, and every use case has a test
//   (test/core/<entity>/<use-case>.test.ts).
// - A moved adapter keeps its old names until they are renamed:
//   test/layers-old-names.json lists them per file, with any other violation
//   waiting for a later epic, and only shrinks.
//
// The rules sit in this folder: places.ts (where a file sits), imports.ts (what
// it may import and call), naming.ts and suffixes.ts (what it is called),
// guards.ts (who may import what) and old-names.ts (the list).
import { maskComments } from "../../scripts/lib/specifiers.ts";
import {
  BUILDS_REPOSITORIES,
  CALLER_CHANGE,
  CHANGES_CALLERS,
  ENTITY_FOLDER,
  entitiesOf,
  entityViolations,
  HUMAN_ANSWER,
  OUTSIDE_TOOLS,
  REPOSITORY,
  STORE_PORT,
} from "./guards.ts";
import {
  BANNED_CALLS,
  externalAllowed,
  featureDeps,
  imports,
  mayImport,
} from "./imports.ts";
import { namingViolations, technologies } from "./naming.ts";
import { classify, isCore } from "./places.ts";

function srcViolations(
  file: string,
  source: string,
  deps: Map<string, string[]>,
  techs: readonly string[],
): string[] {
  const from = classify(file);
  if (from.layer === "unplaced") return [`unplaced: ${file}`];
  const out: string[] = [];
  const mine = (from.feature && deps.get(from.feature)) || [];
  for (const { target, external } of imports(file, source)) {
    if (target !== undefined) {
      if (!mayImport(from, target, mine)) {
        out.push(`import: ${file} -> ${target}`);
      }
      if (target === STORE_PORT && ENTITY_FOLDER.test(file)) {
        out.push(`store: ${file} -> ${target}`);
      }
      if (REPOSITORY.test(target) && !BUILDS_REPOSITORIES.test(file)) {
        out.push(`repository: ${file} -> ${target}`);
      }
      if (file.startsWith(OUTSIDE_TOOLS) && HUMAN_ANSWER.test(target)) {
        out.push(`outside-answer: ${file} -> ${target}`);
      }
      // A use case's own files import each other; no other core file may.
      const changes = CALLER_CHANGE.exec(target)?.[1];
      if (
        changes !== undefined &&
        changes !== CALLER_CHANGE.exec(file)?.[1] &&
        !CHANGES_CALLERS.test(file)
      ) {
        out.push(`outside-grant: ${file} -> ${target}`);
      }
    } else if (!externalAllowed(from, external)) {
      out.push(`external: ${file} -> ${external}`);
    }
  }
  if (isCore(from)) {
    const code = maskComments(source);
    for (const [name, pattern] of BANNED_CALLS) {
      if (pattern.test(code)) out.push(`call: ${file} -> ${name}`);
    }
  }
  // Of main, only its modules are checked by name.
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
export function findViolations(files: Record<string, string>): string[] {
  const deps = featureDeps(files);
  const techs = technologies(files);
  const entities = entitiesOf(files);
  const out = new Set<string>();
  for (const [file, source] of Object.entries(files)) {
    const found = file.startsWith("web/src/")
      ? webViolations(file, source)
      : [
          ...srcViolations(file, source, deps, techs),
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
    const test = `test/core/${entity ?? feature ?? "engine"}/${useCase}.test.ts`;
    return written.has(test) ? [] : [`untested: ${file} -> ${test}`];
  });
  return out.sort();
}
