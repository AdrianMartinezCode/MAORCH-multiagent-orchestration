// Topic names, repo keys and an agent's folder (ADR 0125). Every name is
// checked before it is joined into a path, so nothing escapes.
import { basename, join, resolve } from "node:path";

/** The legacy MEMORY.md shows as this read-only topic. */
export const LEGACY_TOPIC = "legacy";
const TOPIC = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const TOPIC_NAME_MAX = 48;

/** One agent's memory folder under the root. */
export const memoryDir = (memoryRoot: string, agentId: string) =>
  join(resolve(memoryRoot), agentId);

/** Why `topic` is not a writable topic name, or null when it is. */
export function checkTopic(topic: string): string | null {
  if (topic === LEGACY_TOPIC) {
    return "topic 'legacy' is read-only (the old MEMORY.md)";
  }
  if (topic.length > TOPIC_NAME_MAX || !TOPIC.test(topic)) {
    return `bad topic name '${topic}': lowercase letters and digits joined by '-', at most ${TOPIC_NAME_MAX} characters`;
  }
  return null;
}

/** A repo's folder name, safe as one path segment. */
export function sanitizeKey(repo: string): string {
  const key = basename(resolve(repo))
    .replace(/[^A-Za-z0-9._-]/g, "-")
    .replace(/^\.+/, "");
  return key === "" ? "repo" : key;
}
