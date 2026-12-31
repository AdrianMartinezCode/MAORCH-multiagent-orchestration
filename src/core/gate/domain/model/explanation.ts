// Answers to questions about the gate that nobody acts on (ADR 0153).

import { MatrixTooLargeError } from "../errors/matrix-too-large.error.ts";
import type { D, Trace } from "./gate-trace.ts";

/** The most one matrix compares. */
export const MATRIX_MAX_AGENTS = 50;
export const MATRIX_MAX_ACTIONS = 40;

/** Throws `MatrixTooLargeError` above the most one matrix compares. */
export function checkMatrixSize(
  agents: string[],
  actions: MatrixRequest["actions"],
): void {
  if (
    agents.length > MATRIX_MAX_AGENTS ||
    actions.length > MATRIX_MAX_ACTIONS
  ) {
    throw new MatrixTooLargeError(
      `a matrix is at most ${MATRIX_MAX_AGENTS} agents by ${MATRIX_MAX_ACTIONS} actions`,
    );
  }
}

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

/** An action to evaluate, as `writeq` text. */
export type ExplainRequest = {
  agent: string;
  /** The action as a `writeq` term. */
  action: string;
  /** The decision facts, as `writeq` text; replaces the none that explain derives. */
  facts?: string[];
  /** Facts of the agents to add or remove, as `writeq` text. */
  agentFacts?: { add?: string[]; remove?: string[] };
  /** Shortcuts for adding or removing the `tainted` and `granted` facts. */
  tainted?: boolean;
  granted?: boolean;
};

export type MatrixRequest = {
  agents?: string[];
  actions: { label: string; term: string }[];
  tainted: boolean;
  granted: boolean;
};
