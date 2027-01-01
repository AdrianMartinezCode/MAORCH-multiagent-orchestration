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

/** Puts the values in, once: braces inside a value stay as they are. */
export function fillTemplate(
  text: string,
  values: Readonly<Record<string, GraphValue | undefined>>,
): string {
  return text.replace(DOUBLE_BRACES, (whole, name: string) => {
    if (!NAME.test(name)) return whole;
    return textOf(Object.hasOwn(values, name) ? values[name] : undefined);
  });
}
