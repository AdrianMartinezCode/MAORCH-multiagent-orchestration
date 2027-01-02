// `{{parameter}}` in the instructions of a node.

import type { GraphValue } from "./graph.ts";

const DOUBLE_BRACES = /\{\{([\s\S]*?)\}\}/g;
const NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;

/** Whether instructions can name a parameter so. */
export function isParameterName(name: string): boolean {
  return NAME.test(name);
}

/** The parameters a text names, each once, in the order of their first use. */
export function templateReferences(text: string): readonly string[] {
  const names = [...text.matchAll(DOUBLE_BRACES)].map((m) => m[1] ?? "");
  return [...new Set(names.filter((name) => NAME.test(name)))];
}

/** Every text in double braces that is not a reference. */
export function templateProblems(text: string): readonly string[] {
  return [...text.matchAll(DOUBLE_BRACES)]
    .filter((m) => !NAME.test(m[1] ?? ""))
    .map((m) => `not a parameter reference: ${m[0]}`);
}

function textOf(value: GraphValue | undefined): string {
  if (value === undefined || value === null) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** `item` or `item.field`: the item of the node's `for_each`. */
const ITEM = /^item(?:\.([A-Za-z0-9_-]+))?$/;

/** The text without its references to an item, which are no parameters. */
export function withoutItemReferences(text: string): string {
  return text.replace(DOUBLE_BRACES, (whole, name: string) =>
    ITEM.test(name) ? "" : whole,
  );
}

/** `data` is an item that an agent wrote: its place only names it. */
export type TemplateItem = {
  readonly value: GraphValue;
  readonly data: boolean;
};

function itemText({ value, data }: TemplateItem, field?: string): string {
  if (data) {
    return field ? `see \`${field}\` of the item below` : "see the item below";
  }
  if (field === undefined) return textOf(value);
  const record =
    typeof value === "object" && value !== null && !Array.isArray(value);
  return record && Object.hasOwn(value, field)
    ? textOf((value as Readonly<Record<string, GraphValue>>)[field])
    : "";
}

/** Puts the values in, once: braces inside a value stay as they are. */
export function fillTemplate(
  text: string,
  values: Readonly<Record<string, GraphValue | undefined>>,
  item?: TemplateItem,
): string {
  return text.replace(DOUBLE_BRACES, (whole, name: string) => {
    const of = item && ITEM.exec(name);
    if (of) return itemText(item, of[1]);
    if (!NAME.test(name)) return whole;
    return textOf(Object.hasOwn(values, name) ? values[name] : undefined);
  });
}
