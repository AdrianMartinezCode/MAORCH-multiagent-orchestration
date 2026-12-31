// What rules/inventory.json says about the facts the rules take.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DECISION_FACTS } from "./action-parse.ts";

type Inventory = { name: string; kind: string; file: string }[];

const loadInventory = (rulesDir: string): Inventory => {
  try {
    return JSON.parse(readFileSync(join(rulesDir, "inventory.json"), "utf8"));
  } catch {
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
