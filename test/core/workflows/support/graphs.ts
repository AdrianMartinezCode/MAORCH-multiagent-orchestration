// `workflows/dev-change` and `workflows/verify-change` drawn as graphs.

import {
  type Graph,
  OWNER,
} from "../../../../src/features/workflows/domain/model/graph.ts";
import type { KnownParts } from "../../../../src/features/workflows/domain/model/graph-check.ts";

export const known: KnownParts = {
  agents: ["architect", "builder", "reviewer", "verifier"],
  teams: ["dev"],
  shapes: {},
};

export const devChange: Graph = {
  start: "spec",
  policies: ["check_writes"],
  parameters: [
    {
      name: "request",
      type: "text",
      description: "The change to make",
      required: true,
    },
  ],
  nodes: [
    {
      id: "spec",
      kind: "agent",
      agent: "architect",
      instructions: "Write the spec of: {{request}}",
      inputs: [{ node: "approve", output: "text", optional: true }],
      outcomes: ["done"],
      outputs: [{ name: "spec", type: "text" }],
    },
    {
      id: "approve",
      kind: "human",
      instructions: "Build this spec?",
      inputs: [{ node: "spec", output: "spec" }],
      outcomes: ["approve", "change"],
    },
    {
      id: "build",
      kind: "agent",
      agent: "builder",
      instructions: "Build the spec.",
      inputs: [{ node: "spec", output: "spec" }],
      outcomes: ["done"],
      outputs: [{ name: "branch", type: "text" }],
      tags: ["writes"],
    },
    {
      id: "review",
      kind: "agent",
      agent: "reviewer",
      instructions: "Check the branch against the spec.",
      inputs: [
        { node: "spec", output: "spec" },
        { node: "build", output: "branch" },
        { node: "fix", output: "report", optional: true },
      ],
      outcomes: ["pass", "findings"],
      outputs: [{ name: "findings", type: "list" }],
      tags: ["checks"],
    },
    {
      id: "fix",
      kind: "agent",
      agent: "builder",
      instructions: "Fix only these findings.",
      inputs: [
        { node: "build", output: "branch" },
        { node: "review", output: "findings" },
      ],
      outcomes: ["done"],
      outputs: [{ name: "report", type: "text" }],
      tags: ["writes"],
    },
    { id: "done", kind: "end", name: "done", result: "success" },
    { id: "left", kind: "end", name: "findings_left", result: "success" },
  ],
  edges: [
    { from: "spec", to: "approve", on: "done" },
    { from: "approve", to: "build", on: "approve" },
    { from: "approve", to: "spec", on: "change", maxTimes: 3 },
    { from: "approve", to: OWNER, on: "exhausted" },
    { from: "build", to: "review", on: "done" },
    { from: "review", to: "done", on: "pass" },
    { from: "review", to: "fix", on: "findings", maxTimes: 1 },
    { from: "review", to: "left", on: "exhausted" },
    { from: "fix", to: "review", on: "done" },
  ],
};

export const verifyChange: Graph = {
  start: "make",
  policies: ["check_writes"],
  limits: { budgetUsd: 8 },
  parameters: [
    {
      name: "request",
      type: "text",
      description: "The change to make",
      required: true,
    },
    {
      name: "criteria",
      type: "text",
      description: "What done looks like",
      required: true,
    },
  ],
  nodes: [
    {
      id: "make",
      kind: "agent",
      agent: "builder",
      instructions: "{{request}} Criteria: {{criteria}}",
      inputs: [{ node: "judge", output: "findings", optional: true }],
      outcomes: ["done"],
      outputs: [{ name: "branch", type: "text" }],
      tags: ["writes"],
    },
    {
      id: "run-checks",
      kind: "agent",
      agent: "verifier",
      instructions: "Run the checks. Criteria: {{criteria}}",
      inputs: [{ node: "make", output: "branch" }],
      outcomes: ["pass", "fail"],
      outputs: [{ name: "findings", type: "list" }],
      tags: ["checks"],
    },
    {
      id: "review",
      kind: "agent",
      agent: "reviewer",
      instructions: "Judge the diff. Criteria: {{criteria}}",
      inputs: [{ node: "make", output: "branch" }],
      outcomes: ["pass", "fail"],
      outputs: [{ name: "findings", type: "list" }],
      tags: ["checks"],
    },
    {
      id: "judge",
      kind: "agent",
      agent: OWNER,
      join: "all",
      instructions: "Pass only when both verdicts pass.",
      inputs: [
        { node: "run-checks", output: "findings" },
        { node: "review", output: "findings" },
      ],
      outcomes: ["pass", "fail"],
      outputs: [{ name: "findings", type: "list" }],
    },
    {
      id: "limit",
      kind: "human",
      instructions: "Three iterations did not pass. Accept it as it is?",
      inputs: [{ node: "judge", output: "findings" }],
      outcomes: ["accept", "stop"],
    },
    { id: "passed", kind: "end", name: "passed", result: "success" },
    { id: "accepted", kind: "end", name: "accepted", result: "success" },
    { id: "stopped", kind: "end", name: "stopped", result: "stopped" },
  ],
  edges: [
    { from: "make", to: "run-checks", on: "done" },
    { from: "make", to: "review", on: "done" },
    { from: "run-checks", to: "judge", on: "pass" },
    { from: "run-checks", to: "judge", on: "fail" },
    { from: "review", to: "judge", on: "pass" },
    { from: "review", to: "judge", on: "fail" },
    { from: "judge", to: "passed", on: "pass" },
    { from: "judge", to: "make", on: "fail", maxTimes: 2 },
    { from: "judge", to: "limit", on: "exhausted" },
    { from: "limit", to: "accepted", on: "accept" },
    { from: "limit", to: "stopped", on: "stop" },
  ],
};
