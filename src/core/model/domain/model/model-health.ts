import type { Classified, ErrorClass } from "./model-error.ts";
import type { Limits } from "./models-config.ts";

// The health of one model (ADR 0062): cooldowns after failures and request
// counts for `rpm` / `rpd`.

export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 10 * 60_000;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export type ModelHealth = {
  /** Epoch ms; absent or past means available. */
  readonly coolUntil?: number;
  readonly failures: number;
  readonly lastReason?: ErrorClass;
  readonly lastError?: string;
  /** Start times of recent calls, for `rpm` / `rpd`; older than a day are dropped. */
  readonly calls: readonly number[];
};

export type HealthView = Omit<ModelHealth, "calls"> & {
  readonly callsToday: number;
};

/** Why a model cannot take a call now, and until when. */
export type Unavailable = { reason: "cooling" | "limit"; until: number };

const today = (calls: readonly number[], now: number) =>
  calls.filter((t) => t > now - DAY);

export const ModelHealth = {
  /** A model nothing has been heard of. */
  fresh: (): ModelHealth => ({ failures: 0, calls: [] }),

  /** Undefined when the model can take a call now. */
  unavailable(
    h: ModelHealth,
    now: number,
    limits: Limits | undefined,
  ): Unavailable | undefined {
    if (h.coolUntil !== undefined && h.coolUntil > now) {
      return { reason: "cooling", until: h.coolUntil };
    }
    const calls = today(h.calls, now);
    if (limits?.rpm !== undefined) {
      const recent = calls.filter((t) => t > now - MINUTE);
      if (recent.length >= limits.rpm) {
        return { reason: "limit", until: (recent[0] as number) + MINUTE };
      }
    }
    if (limits?.rpd !== undefined && calls.length >= limits.rpd) {
      return { reason: "limit", until: (calls[0] as number) + DAY };
    }
    return undefined;
  },

  /** A call is starting: counts toward `rpm` / `rpd` whatever its outcome. */
  started: (h: ModelHealth, now: number): ModelHealth => ({
    ...h,
    calls: [...today(h.calls, now), now],
  }),

  succeeded(h: ModelHealth): ModelHealth {
    const { coolUntil: _c, lastReason: _r, lastError: _e, ...rest } = h;
    return { ...rest, failures: 0 };
  },

  /** Records a failure and sets the cooldown the classification asks for. */
  failed(h: ModelHealth, c: Classified, now: number): ModelHealth {
    const failures = h.failures + 1;
    const noted = { ...h, failures, lastReason: c.cls, lastError: c.message };
    if (c.cooldown === null) return noted;
    const ms =
      c.cooldown === "backoff"
        ? Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS)
        : c.cooldown;
    return { ...noted, coolUntil: now + ms };
  },

  /** What the API shows; a past cooldown is left out. */
  view(h: ModelHealth, now: number): HealthView {
    const { calls, coolUntil, ...rest } = h;
    return {
      ...rest,
      ...(coolUntil !== undefined && coolUntil > now && { coolUntil }),
      callsToday: today(calls, now).length,
    };
  },
};
