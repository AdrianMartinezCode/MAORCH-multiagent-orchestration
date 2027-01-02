// Limits read when modules load (a tool schema's text), so this file imports
// nothing: whatever loads first, the value is set (ADR 0130, 0138).

/** Longest a tool call waits, so it never outlives an MCP client's timeout. */
export const MAX_WAIT_SECONDS = 30;

/** The seconds a call waits: what it asked for, else `fallback`, within 0 and the maximum. */
export const clampWait = (seconds: number | undefined, fallback: number) =>
  Math.max(0, Math.min(MAX_WAIT_SECONDS, seconds ?? fallback));
