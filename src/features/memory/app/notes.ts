// Notes of any agent as an outside session sees them (ADR 0169): a stable id per
// note, where it came from, and a lookup by id inside one agent's folder.

import { join } from "node:path";
import type { CheckAgentExistsPort } from "../../../core/agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../core/agent/queries/check-agent-exists/check-agent-exists.query.ts";
import type { MessageQueue } from "../../../core/message/ports/out/message.queue.ts";
import { RefusedError } from "../../../core/shared/refused.error.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import type { Transactional } from "../../../ports/store/store.ts";
import {
  type FoundNote,
  type LocatedTopic,
  matchesFilter,
  type NoteFilter,
  type NoteOrigin,
  type NoteView,
  noteId as noteIdOf,
  noteTag,
  noteViews,
} from "../domain/model/note-view.ts";
import type { MemoryScope } from "../domain/model/topic.ts";
import type { MemoryChangeRepos } from "../ports/out/note-change.repository.ts";
import { listTopics, memoryFiles, readLegacy } from "./files.ts";
import { memoryDir } from "./names.ts";

export type { FoundNote, NoteFilter, NoteView };

/** What listing and changing notes read: the message and feedback a note's tag names, and the change records. */
export type NotesStore = Pick<MessageQueue, "get"> &
  Transactional &
  MemoryChangeRepos & {
    readonly feedback?: {
      get(id: string): { taskId: string; createdAt: string } | null;
    };
  };

export type NotesCtx = {
  store: NotesStore;
  /** Where agents' notes live. */
  memoryRoot: string;
  /** Tells an agent's name from any other, a broken agent's too. */
  agents: { exists: CheckAgentExistsPort };
  /** The `agents/` folder. */
  agentsDir: string;
};

const digest = (text: string) => memoryFiles().digest(text);

/** The id of a note, hashed by the bound disk access. */
export const noteId = (
  agent: string,
  scope: MemoryScope,
  projectKey: string | null,
  topic: string,
  text: string,
): string => noteIdOf(digest, agent, scope, projectKey, topic, text);

/** The folders of one existing agent's notes; `not_found` for a name that is no agent (so `../x` never reaches a path). */
export function agentFolders(
  ctx: NotesCtx,
  agent: string,
): { memDir: string; agentDir: string } {
  if (!ctx.agents.exists.execute(new CheckAgentExistsQuery(agent))) {
    throw new RefusedError(`no agent '${agent}'`, "not_found");
  }
  return {
    memDir: memoryDir(ctx.memoryRoot, agent),
    agentDir: join(ctx.agentsDir, agent),
  };
}

/** Where a note of the tag came from: its task and when. */
function origin(store: NotesStore, note: string): NoteOrigin {
  const tag = noteTag(note);
  if (!tag) return { task: null, created: null };
  if (tag.startsWith("fb_")) {
    const fb = store.feedback?.get(tag);
    return fb
      ? { task: fb.taskId, created: fb.createdAt }
      : { task: null, created: null };
  }
  const msg = store.get(tag);
  return msg
    ? { task: Task.idOf(msg.thread), created: msg.createdAt }
    : { task: null, created: null };
}

/** Every topic of one agent: legacy, role, then each project folder. */
function locate(ctx: NotesCtx, agent: string): LocatedTopic[] {
  const { memDir, agentDir } = agentFolders(ctx, agent);
  const legacy = readLegacy(agentDir);
  const role = join(memDir, "role");
  return [
    ...(legacy
      ? [{ scope: "role" as const, project: null, dir: role, topic: legacy }]
      : []),
    ...listTopics(role).map((topic) => ({
      scope: "role" as const,
      project: null,
      dir: role,
      topic,
    })),
    ...memoryFiles()
      .projects(memDir)
      .flatMap(({ key, dir, path }) =>
        listTopics(dir).map((topic) => ({
          scope: "project" as const,
          project: { key, path },
          dir,
          topic,
        })),
      ),
  ];
}

const viewsOf = (
  ctx: NotesCtx,
  agent: string,
  at: LocatedTopic,
  pending: Map<string, string>,
) =>
  noteViews(at, {
    agent,
    digest,
    originOf: (note) => origin(ctx.store, note),
    pending,
  });

const pendingOf = (ctx: NotesCtx, agent: string) =>
  new Map(ctx.store.memoryChanges.pending(agent).map((c) => [c.noteId, c.id]));

/** One agent's notes, by scope, project and topic; the legacy topic is listed read-only. */
export function listNotes(
  ctx: NotesCtx,
  agent: string,
  filter: NoteFilter = {},
): NoteView[] {
  const pending = pendingOf(ctx, agent);
  return locate(ctx, agent)
    .filter((at) => matchesFilter(at, filter))
    .flatMap((at) => viewsOf(ctx, agent, at, pending).map((v) => v.view));
}

/** The note with this id in this agent's folder, with its topic and where to write it; null when none. */
export function findNote(
  ctx: NotesCtx,
  agent: string,
  id: string,
): FoundNote | null {
  const pending = pendingOf(ctx, agent);
  for (const at of locate(ctx, agent)) {
    const hit = viewsOf(ctx, agent, at, pending).find((v) => v.view.id === id);
    if (hit) {
      return { note: hit.view, line: hit.note, topic: at.topic, dir: at.dir };
    }
  }
  return null;
}
