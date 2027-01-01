import type {
  MemoryScope,
  ProjectFolder,
  Topic,
} from "../../domain/model/topic.ts";

export interface TopicRepository {
  /** One topic file, or null when it does not exist. */
  readTopic(dir: string, name: string): Topic | null;
  /** Every topic in a scope folder, sorted by name; a broken file is left out. */
  listTopics(dir: string | null): Topic[];
  /** Writes a topic with `modified` set to `now`; with no notes left the file is deleted. */
  writeTopic(dir: string, topic: Topic, now: Date): void;
  /** `agents/<id>/memory/MEMORY.md` as the read-only, always-loaded `legacy` topic. */
  readLegacy(agentDir: string): Topic | null;
  /** The text of a legacy MEMORY.md, or null when the file does not exist. */
  readLegacyText(file: string): string | null;
  /** Deletes the legacy file and its folder when that is empty. */
  removeLegacy(file: string): void;
  /**
   * The key of `repo` under `<agentMemDir>/projects`: the folder whose `.path`
   * is the repo (the sanitised basename before any other). With none, the
   * basename, or `<base>-<6 hex>` when another repo holds it or it is in
   * `taken`. A read creates nothing; with `create` the folder and its `.path`
   * are written. A linked git worktree has its main worktree's key and `.path`.
   */
  projectKey(
    agentMemDir: string,
    repo: string,
    opts?: { create?: boolean; taken?: readonly string[] },
  ): string;
  /**
   * The folder of one scope's topics, or null for a project scope with no
   * project: no repo, or one that `keepsNoProject`. `create` is as in
   * `projectKey`.
   */
  scopeDir(
    agentMemDir: string,
    repo: string | null,
    scope: MemoryScope,
    create?: boolean,
  ): string | null;
  /** The project folders under `<agentMemDir>/projects`, sorted by key. */
  projects(agentMemDir: string): ProjectFolder[];
  /** The sha256 of `text` as hex (the feature code holds no `node:crypto`). */
  digest(text: string): string;
}
