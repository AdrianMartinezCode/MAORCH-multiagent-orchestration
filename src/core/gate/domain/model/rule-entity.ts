// The rules as the page browses them (ADR 0153).

import type { ClauseRef, D, FactGroup, Strength } from "./gate-trace.ts";

export type RulesVersion = { hash: string; files: Record<string, string> };

export type EntitySummary = {
  id: string;
  kind: "core" | "feature" | "lib" | "team" | "agent";
  label: string;
  clauseCount: number;
  error?: string;
};

export type Entity = EntitySummary & {
  files: {
    path: string;
    hash: string;
    loadError?: { line: number; message: string };
  }[];
  clauses: { ref: ClauseRef; text: string; rule?: string; hasCut: boolean }[];
  restricts?: {
    ref: ClauseRef;
    text: string;
    name: string;
    decision: D | null;
    via: string;
    form: "restrict" | "uses" | "rule";
    strength: Strength;
  }[];
  facts?: FactGroup[];
  members?: string[];
};

export type Affected = {
  rule: string;
  clause: ClauseRef | null;
  text: string;
  agents: {
    id: string;
    through: string;
    changed7d: Partial<Record<D, number>>;
  }[];
};
