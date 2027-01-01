// What rules/inventory.json says about the facts the rules take.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isFileError, isNoEntry } from "../definitions/file-errors.ts";
import { DECISION_FACTS } from "./action-parse.ts";

type Inventory = { name: string; kind: string; file: string }[];

const loadInventory = (rulesDir: string): Inventory => {
  const file = join(rulesDir, "inventory.json");
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    if (isNoEntry(err)) return [];
    if (!isFileError(err) && !(err instanceof SyntaxError)) throw err;
    // Only traces read it: the server starts without it.
    process.stderr.write(`rules: ${file}: ${(err as Error).message}\n`);
    return [];
  }
};

/** `name/arity` of the facts an agent's spec gives (not the decision's own). */
export function agentFactPreds(rulesDir: string): Set<string> {
  return new Set(
    loadInventory(rulesDir)
      .filter((e) => e.kind === "fact" && !DECISION_FACTS.has(e.name))
      .map((e) => e.name),
  );
}
