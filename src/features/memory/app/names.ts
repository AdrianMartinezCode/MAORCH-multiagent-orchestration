// Project keys and scope folders of agent memory (ADR 0125), which ask the
// disk through `TopicRepository`; the name rules are in
// `domain/model/topic-name.ts`.
import type { MemoryScope } from "../domain/model/topic.ts";
import { memoryFiles } from "./files.ts";

export {
  checkTopic,
  LEGACY_TOPIC,
  memoryDir,
  sanitizeKey,
} from "../domain/model/topic-name.ts";

/**
 * The key of `repo` under `<agentMemDir>/projects`: the sanitised basename,
 * or `<base>-<6 hex>` when another repo already holds that folder. A read
 * creates nothing; with `create` the folder and its `.path` are written (the
 * `TopicRepository` port does the disk work).
 */
export function projectKey(
  agentMemDir: string,
  repo: string,
  opts: { create?: boolean } = {},
): string {
  return memoryFiles().projectKey(agentMemDir, repo, opts);
}

/** The folder of one scope's topics, or null for a project scope with no project. */
export function scopeDir(
  agentMemDir: string,
  repo: string | null,
  scope: MemoryScope,
  create = false,
): string | null {
  return memoryFiles().scopeDir(agentMemDir, repo, scope, create);
}
