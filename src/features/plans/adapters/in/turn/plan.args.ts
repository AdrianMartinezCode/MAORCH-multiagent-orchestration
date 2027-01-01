// The plan tools' raw arguments read into typed data: `set_plan`'s draft, every
// problem of its shape reported at once, and `update_plan`'s step and status.

import {
  type PlanStep,
  STEP_STATUSES,
  type StepStatus,
} from "../../../domain/model/plan.ts";
import type { PlanDraft } from "../../../domain/model/plan-draft.ts";

const MAX_TEXT = 2000;

const isText = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

const textList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(isText);

/** Undefined when `v` is no text, so it names no step of a plan. */
export const readStep = (v: unknown): string | undefined =>
  typeof v === "string" ? v : undefined;

/** Undefined when `v` is not a step status. */
export const readStepStatus = (v: unknown): StepStatus | undefined =>
  STEP_STATUSES.find((status) => status === v);

/** The draft in `args` (`size`, `rationale`, `risks?`, `steps`, `reason?`), or what is wrong with its shape. */
export function readDraft(
  args: Record<string, unknown>,
): { draft: PlanDraft } | { errors: string[] } {
  const errors: string[] = [];
  const { size, rationale, risks, steps, reason } = args;
  if (!isText(size)) errors.push("'size' must be one of the workflow's sizes");
  if (!isText(rationale) || rationale.length > MAX_TEXT) {
    errors.push(
      `'rationale' must be a non-empty string of at most ${MAX_TEXT} characters: why this size and these steps`,
    );
  }
  if (risks !== undefined && !textList(risks)) {
    errors.push("'risks' must be a list of strings");
  }
  if (reason !== undefined && !isText(reason)) {
    errors.push("'reason' must be a non-empty string");
  }
  if (!Array.isArray(steps) || steps.length === 0) {
    errors.push("'steps' must be a non-empty list");
    return { errors };
  }
  const out: PlanStep[] = [];
  steps.forEach((raw, i) => {
    const at = `steps[${i}]`;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      errors.push(`${at} must be an object`);
      return;
    }
    const s = raw as Record<string, unknown>;
    const { id, template, title, agent, depends_on, gate, acceptance } = s;
    if (!isText(id)) errors.push(`${at}.id must be a non-empty string`);
    if (!isText(template))
      errors.push(`${at}.template must name a step template`);
    if (!isText(title)) errors.push(`${at}.title must be a non-empty string`);
    if (agent !== undefined && !isText(agent)) {
      errors.push(`${at}.agent must be an agent id`);
    }
    if (depends_on !== undefined && !textList(depends_on)) {
      errors.push(`${at}.depends_on must be a list of step ids`);
    }
    if (gate !== undefined && gate !== "human") {
      errors.push(`${at}.gate must be human`);
    }
    if (acceptance !== undefined && !textList(acceptance)) {
      errors.push(`${at}.acceptance must be a list of strings`);
    }
    out.push({
      id: String(id ?? "").trim(),
      template: String(template ?? "").trim(),
      title: String(title ?? "").trim(),
      ...(isText(agent) && { agent: agent.trim() }),
      dependsOn: textList(depends_on) ? depends_on.map((d) => d.trim()) : [],
      ...(gate === "human" && { gate: "human" as const }),
      acceptance: textList(acceptance) ? acceptance : [],
    });
  });
  if (errors.length > 0) return { errors };
  return {
    draft: {
      size: String(size).trim(),
      rationale: String(rationale).trim(),
      risks: textList(risks) ? risks : [],
      steps: out,
      ...(isText(reason) && { reason: reason.trim() }),
    },
  };
}
