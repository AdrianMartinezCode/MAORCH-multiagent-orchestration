// Which gate decisions keep a trace (ADR 0153): a mode per agent over a default.

import { InvalidTraceSettingsError } from "../errors/invalid-trace-settings.error.ts";
import type { GateDecision } from "./gate-result.ts";

/** No trace, a trace of every decision that is not an allow, or of all. */
export type Mode = "off" | "non_allow" | "all";

export type TraceSettings = {
  readonly default: Mode;
  readonly agents: Readonly<Record<string, Mode>>;
};

/** The traces that are kept, and their retention caps. */
export type TraceStats = {
  traces: number;
  bytes: number;
  maxBytes: number;
  maxDays: number;
};

export type TraceSettingsReport = {
  settings: TraceSettings;
  stats: TraceStats;
};

export const MODES: readonly Mode[] = ["off", "non_allow", "all"];

const isMode = (v: unknown): v is Mode => MODES.some((mode) => mode === v);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const DEFAULT: TraceSettings = { default: "non_allow", agents: {} };

export const TraceSettings = {
  default: DEFAULT,

  /** The settings in `value`; a missing field takes its default. */
  parse(value: unknown): TraceSettings {
    if (!isRecord(value)) {
      throw new InvalidTraceSettingsError("trace settings must be an object");
    }
    const { default: mode, agents } = value;
    if (mode !== undefined && !isMode(mode)) {
      throw new InvalidTraceSettingsError(
        `unknown trace mode '${String(mode)}'`,
      );
    }
    if (agents !== undefined && !isRecord(agents)) {
      throw new InvalidTraceSettingsError(
        "trace settings 'agents' must be an object",
      );
    }
    const out: Record<string, Mode> = {};
    for (const [id, m] of Object.entries(agents ?? {})) {
      if (!isMode(m)) {
        throw new InvalidTraceSettingsError(
          `unknown trace mode '${String(m)}' for ${id}`,
        );
      }
      out[id] = m;
    }
    return { default: mode ?? DEFAULT.default, agents: out };
  },

  /** The mode for `agent`: its own, else the default. */
  modeFor(settings: TraceSettings, agent: string): Mode {
    return settings.agents[agent] ?? settings.default;
  },
};

/** The old names, only for `gate-api-route.ts` until E6 slice 3 rewrites it. */
export const parseTraceSettings = TraceSettings.parse;
export const modeFor = TraceSettings.modeFor;

/** Whether a decision gets a trace under `mode`. */
export function shouldTrace(mode: Mode, decision: GateDecision): boolean {
  return mode === "all" || (mode === "non_allow" && decision !== "allow");
}
