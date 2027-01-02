import type { ModelRequest } from "./model-call.ts";
import type { Unavailable } from "./model-health.ts";
import type { Strategy } from "./models-config.ts";

// The rules of a fallback chain (ADR 0062): the order of its members, why one is
// skipped, and which are tried.

/** What a chain knows about one member. */
export type ChainMember = {
  /** False: cannot call tools. */
  tools?: boolean;
  context?: number;
};

/** Why a member is skipped, and until when if waiting would help. */
export type SkipReason = { reason: string; until?: number };

/** Characters / 4 over messages and tool schemas: rough, but enough to skip small windows. */
export function estimateTokens(req: ModelRequest): number {
  let chars = JSON.stringify(req.tools).length;
  for (const m of req.messages) {
    chars += m.content.length;
    if (m.role !== "tool" && m.toolCalls)
      chars += JSON.stringify(m.toolCalls).length;
  }
  return Math.ceil(chars / 4);
}

/** The members in the order the chain's n-th call (from 0) tries them. */
export function chainOrder<T>(
  members: readonly T[],
  strategy: Strategy,
  call: number,
): T[] {
  const start = strategy === "round-robin" ? call % members.length : 0;
  return [...members.slice(start), ...members.slice(0, start)];
}

/** Why a member is skipped for this request, if it is. */
export function skipReason(
  member: ChainMember,
  req: ModelRequest,
  tokens: number,
  unavailable: Unavailable | undefined,
): SkipReason | undefined {
  if (member.tools === false && req.tools.length > 0)
    return { reason: "no_tools" };
  if (member.context !== undefined && tokens > member.context)
    return { reason: "context" };
  return (
    unavailable && { reason: unavailable.reason, until: unavailable.until }
  );
}

/**
 * The members to try, from the ordered ones and why each is skipped. Fails open:
 * with nothing ready, the skipped ones that may still answer, soonest first.
 */
export function chainQueue<T>(
  verdicts: readonly { member: T; skip: SkipReason | undefined }[],
): T[] {
  const ready: T[] = [];
  const waiting: { member: T; until: number }[] = [];
  for (const { member, skip } of verdicts) {
    if (!skip) ready.push(member);
    // Cooling or over a limit may still answer; missing tools or context will not.
    else if (skip.until !== undefined)
      waiting.push({ member, until: skip.until });
  }
  if (ready.length > 0) return ready;
  return waiting.sort((a, b) => a.until - b.until).map((w) => w.member);
}
