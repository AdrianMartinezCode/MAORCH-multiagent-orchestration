// No text of a default shape names something that does not exist for the one
// who reads it: a parameter, an input, a document, a file or a tool.
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { FsDefaultShapeReader } from "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";
import type {
  AgentNode,
  Graph,
  HumanNode,
} from "../../../src/features/workflows/domain/model/graph.ts";

const root = join(import.meta.dirname, "../../..");

/** Files that the agents of a run write, so a text may name them. */
const RUN_FILES = ["map.md", "bugs.md", "report.md", "run.md", "findings.md"];

const namesIn = (path: string): string[] =>
  existsSync(join(root, path))
    ? readdirSync(join(root, path), { recursive: true, encoding: "utf8" })
    : [];

/** The files of the old workflow folders, which no reader of a shape has. */
const OLD_FILES = new Set(
  [
    "workflows",
    ...namesIn("agents")
      .filter((path) => /^[^/]+\/workflows$/.test(path))
      .map((path) => `agents/${path}`),
  ]
    .flatMap(namesIn)
    .map((path) => basename(path))
    .filter((file) => file.endsWith(".md") && !RUN_FILES.includes(file)),
);

type Reader = AgentNode | HumanNode;

const found = (text: string, pattern: RegExp): string[] =>
  [...text.matchAll(pattern)].map((m) => m[1] as string);

function textsOf(graph: Graph, node: Reader): string[] {
  const attached = (graph.documents ?? [])
    .filter((d) => node.documents?.includes(d.name))
    .map((d) => d.text);
  const acceptance = node.kind === "agent" ? (node.acceptance ?? "") : "";
  return [node.instructions, acceptance, ...attached];
}

function unknownNames(graph: Graph, node: Reader, text: string): string[] {
  const parameters = (graph.parameters ?? []).map((p) => p.name);
  const inputs = (node.inputs ?? []).map((i) => `${i.node}.${i.output}`);
  const known = [
    ...parameters,
    ...inputs,
    ...(node.inputs ?? []).flatMap((i) => [i.node, i.output]),
  ];
  const ids = graph.nodes.map((n) => n.id);
  return [
    ...found(text, /\{\{\s*([\w.-]+)\s*\}\}/g)
      .filter((name) => !parameters.includes(name))
      .map((name) => `{{${name}}} is no parameter`),
    ...found(text, /`([a-z_]+\.[a-z_]+)`/g)
      // `map.md` is a file, not the output `md` of the node `map`.
      .filter((ref) => ids.includes(ref.split(".")[0] as string))
      .filter((ref) => !ref.endsWith(".md") && !inputs.includes(ref))
      .map((ref) => `${ref} is no input of it`),
    ...found(text, /\bthe input `([^`]+)`/gi)
      .filter((name) => !known.includes(name))
      .map((name) => `the input ${name} is not there`),
  ];
}

function unattachedDocuments(
  graph: Graph,
  node: Reader,
  text: string,
): string[] {
  return (graph.documents ?? [])
    .map((d) => d.name)
    .filter((name) => !node.documents?.includes(name))
    .filter((name) =>
      new RegExp(
        `\`${name}\`|\\bdocument \`?${name}\\b|\\bthe \`?${name}\`? document\\b`,
        "i",
      ).test(text),
    )
    .map((name) => `document ${name} is not attached`);
}

function oldThings(text: string): string[] {
  const files = found(text, /`([^`\s]+\.md)`/g).filter((path) =>
    OLD_FILES.has(basename(path)),
  );
  const mentions = found(
    text,
    /(WORKFLOW\.md|\btemplates\/|\bprotocols\/|^Workflow: )/gm,
  );
  const tools = found(
    text,
    /\b(create_task|read_workflow|get_plan|set_plan|update_plan)\b/g,
  );
  return [...files, ...mentions, ...tools].map((x) => `names ${x.trim()}`);
}

function offences(shape: string, graph: Graph): string[] {
  const all = graph.nodes.flatMap((node) =>
    node.kind !== "agent" && node.kind !== "human"
      ? []
      : textsOf(graph, node).flatMap((text) =>
          [
            ...unknownNames(graph, node, text),
            ...unattachedDocuments(graph, node, text),
            ...oldThings(text),
          ].map((what) => `${shape}/${node.id}: ${what}`),
        ),
  );
  return [...new Set(all)];
}

const drafts = new FsDefaultShapeReader()
  .all()
  .flatMap((f) => ("draft" in f ? [f.draft] : []));

describe("the texts of the default shapes", () => {
  it("name nothing that does not exist for their reader", () => {
    expect(drafts).not.toEqual([]);
    expect(drafts.flatMap((d) => offences(d.name, d.graph))).toEqual([]);
  });
});
