// The arguments of an MCP tool: one zod schema both lists and parses them
// (docs/standards/patterns.md, "Validation").
import { z } from "zod";
import { RefusedError } from "../../../core/shared/refused.error.ts";

/** The `inputSchema` a tool lists. It does not say unknown arguments are refused. */
export function toolSchema(schema: z.ZodObject): Record<string, unknown> {
  const { $schema, additionalProperties, ...listed } = z.toJSONSchema(schema);
  return listed;
}

/**
 * A string argument, trimmed and not empty. `refine` and not `min()`, which
 * would add keys to the listed schema.
 */
export const text = (name: string) => {
  const error = `'${name}' must be a non-empty string`;
  return z
    .string({ error })
    .trim()
    .refine((v) => v !== "", { error });
};

/** `args` as `schema` reads them, or a refusal with the first thing wrong. */
export function parseArgs<S extends z.ZodType>(
  schema: S,
  args: Record<string, unknown>,
): z.output<S> {
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    const [first] = parsed.error.issues;
    throw new RefusedError(first?.message ?? parsed.error.message, "invalid");
  }
  return parsed.data;
}
