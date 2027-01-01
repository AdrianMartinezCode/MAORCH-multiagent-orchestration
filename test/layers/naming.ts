// The names of components.md: what one file's folder, suffix, exports and words
// may say.
import { posix } from "node:path";
import { maskComments } from "../../scripts/lib/specifiers.ts";
import { type Place, REGISTRIES_OUTSIDE_ENGINE } from "./places.ts";
import {
  folderNeeds,
  missingContract,
  requiredExport,
  suffixFits,
} from "./suffixes.ts";

/** Entities whose singular name ends in one `s`. */
const PLURAL_ENTITIES = ["metrics"];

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

/** The lower-case words of a kebab, dotted, camel or Pascal name. */
const words = (name: string) =>
  name
    .split(/[^A-Za-z0-9]+|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());

/**
 * The technologies an out port may not name: one per out adapter folder.
 * `memory` is also what the memory feature stores, so a port may say it.
 */
export function technologies(files: Record<string, string>): string[] {
  const folders = Object.keys(files).flatMap(
    (file) => /^src\/adapters\/out\/([^/]+)\//.exec(file)?.[1] ?? [],
  );
  return [...new Set([...folders, "prolog"])].filter((t) => t !== "memory");
}

/** Whether a run of words in `name` spells `word` (`OpenAi`, `SQLite`). */
export function spells(name: string, word: string): boolean {
  const parts = words(name);
  const wanted = word.replaceAll("-", "");
  return parts.some((_, i) =>
    parts
      .slice(i)
      .some((_, n) => parts.slice(i, i + n + 1).join("") === wanted),
  );
}

/** Suffix, folder, export name, contract and banned words of one file. */
export function namingViolations(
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
  } else if (
    suffix &&
    !suffixFits(suffix, place) &&
    !REGISTRIES_OUTSIDE_ENGINE.includes(file)
  ) {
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
