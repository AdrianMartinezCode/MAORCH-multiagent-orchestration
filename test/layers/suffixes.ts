// What a file's dot suffix says: the folder it belongs in, the kind a folder
// asks for, the name the file exports and what that export declares.
import { type Place, REGISTRIES_OUTSIDE_ENGINE } from "./places.ts";

/** The kinds of out port: the table of docs/standards/components.md. */
export const PORT_KINDS: readonly string[] = [
  "Repository",
  "Reader",
  "Queue",
  "Publisher",
  "Subscriber",
  "Gateway",
  "Runner",
  "Policy",
  "Log",
  "UnitOfWork",
  "Clock",
  "Generator",
  "Factory",
];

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

const PORT_SUFFIXES = PORT_KINDS.map(kebab);
/** Out ports whose whole file name is the kind (layout.md, "File names"). */
const BARE_PORTS = ["unit-of-work", "clock"];

/** The folder requirement `file` does not meet, if any. */
export function folderNeeds(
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
    ["command", "query", "use-case", "port"].includes(suffix ?? "") &&
    name !== `${place.useCase}.${suffix}`
  ) {
    return place.useCase;
  }
  return undefined;
}

/** Whether a file with this dot suffix belongs at `place`. */
export function suffixFits(suffix: string, place: Place): boolean {
  const { layer, side } = place;
  if (PORT_SUFFIXES.includes(suffix)) {
    return (
      (layer === "ports" && side === "out") ||
      (layer === "adapters" && side === "out") ||
      layer === "shared" ||
      layer === "engine"
    );
  }
  if (layer === "engine" && place.useCase) {
    return ["command", "use-case", "port"].includes(suffix);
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
    case "commands":
    // A step a feature adds to the chain of a tool call.
    case "step":
      return layer === "adapters" && side === "in";
    case "mapper":
      return layer === "adapters";
    case "process":
    case "registry":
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
export function requiredExport(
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
    "registry",
    "domain-service",
    ...PORT_SUFFIXES,
  ];
  // Entry points and mappers export functions: no name to check.
  return typed.includes(suffix) ? [pascal(name), type] : undefined;
}

/**
 * What the heading of a use case or of an in port does not say: which port it
 * is, and that the port takes a command or a query.
 */
export function missingContract(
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
