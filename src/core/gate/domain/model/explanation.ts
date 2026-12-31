// Answers to questions about the gate that nobody acts on (ADR 0153).

import type { D, Trace } from "./gate-trace.ts";

export type Explanation = {
  decision: D;
  rule: string;
  reEvaluation?: {
    at: string;
    rulesVersion: string;
    originalRulesVersion: string | null;
    changedFiles: string[];
    storedFacts: string[];
    sameResult: boolean;
  };
  trace: Trace;
};

/** 400 bodies of explain and matrix. */
export type ActionError =
  | { error: "syntax"; message: string; column: number }
  | { error: "action"; message: string };

export type Matrix = {
  rulesVersion: string;
  columns: { label: string; term: string }[];
  rows: {
    agent: string;
    cells: { decision: D; rule: string; error?: string }[];
  }[];
};
