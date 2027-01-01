// Moving the notes a git worktree's folder holds into its repo's folder: what
// the merged topics say, and whether every note got there.
import { TOPIC_NOTES_MAX } from "./memory-section.ts";
import { noteText, type Topic } from "./topic.ts";
import { TOPIC_NAME_MAX } from "./topic-name.ts";

const WORKTREE = /^(.+)\/(?:\.claude|data)\/worktrees\/[^/]+\/?$/;

/** The repo a worktree path names, for a worktree that is gone; else null. */
export const repoFromWorktreePath = (path: string): string | null =>
  WORKTREE.exec(path)?.[1] ?? null;

export type IncomingTopics = { key: string; topics: readonly Topic[] };

/** One topic of the repo's folder that a move writes. */
export type TargetTopic = {
  readonly name: string;
  /** Notes the repo's folder had, and has after the move. */
  readonly before: number;
  readonly after: number;
  /** The source folder keys the notes come from. */
  readonly from: readonly string[];
  /** The full topic these notes did not fit in, or null. */
  readonly overflowOf: string | null;
  readonly droppedDescriptions: readonly string[];
};

export type MoveSource = {
  readonly key: string;
  readonly path: string;
  /** The worktree is gone: its repo was taken from its path. */
  readonly gone?: true;
  readonly topics: readonly {
    readonly name: string;
    readonly notes: number;
  }[];
  readonly outcome: "planned" | "moved" | "kept";
  readonly reason?: string;
};

export type Move = {
  readonly agent: string;
  readonly repo: string;
  readonly targetKey: string;
  /** Role and project topics the prompt would list after the move. */
  readonly index: number;
  readonly sources: readonly MoveSource[];
  readonly topics: readonly TargetTopic[];
};

/** `move` with what became of its source at `at`. */
export const withOutcome = (
  move: Move,
  at: number,
  result: Pick<MoveSource, "outcome" | "reason">,
): Move => ({
  ...move,
  sources: move.sources.map((s, i) => (i === at ? { ...s, ...result } : s)),
});

export type SkippedFolder = {
  readonly agent: string;
  readonly key: string;
  readonly path: string;
  readonly reason: string;
};

export type MovePlan = {
  readonly moves: readonly Move[];
  readonly skipped: readonly SkippedFolder[];
};

const tagged = (line: string) => line.trim() !== noteText(line);

/** Whether `line` is in `notes`; an untagged line is there under any tag. */
const holds = (notes: readonly string[], line: string) =>
  notes.includes(line) ||
  (!tagged(line) && notes.some((n) => noteText(n) === line.trim()));

const sibling = (name: string, n: number) =>
  `${name.slice(0, TOPIC_NAME_MAX - `-${n}`.length).replace(/-+$/, "")}-${n}`;

/** Whether `other` is `name` or a topic `name` overflowed into. */
const inFamily = (name: string, other: string) => {
  const n = /-(\d+)$/.exec(other)?.[1];
  return other === name || (n !== undefined && sibling(name, +n) === other);
};

const latest = (a: string | null, b: string | null) =>
  (Date.parse(b ?? "") || 0) > (Date.parse(a ?? "") || 0) ? b : a;

type Merged = {
  topic: Topic;
  from: Set<string>;
  overflowOf: string | null;
  dropped: string[];
};

/**
 * The topics to write when `incoming` joins `target`. Same names merge; a line
 * is written once; two msg tags on one text are both kept; what does not fit in
 * a topic goes to `<name>-2`, and the repo's own lines never move.
 */
export function mergeTopics(
  target: readonly Topic[],
  incoming: readonly IncomingTopics[],
): { topic: Topic; report: TargetTopic }[] {
  const own = new Map(target.map((t) => [t.name, t]));
  const merged = new Map<string, Merged>();
  const all = incoming.flatMap((s) =>
    s.topics.map((topic) => ({ key: s.key, topic })),
  );
  const names = [...new Set(all.map((i) => i.topic.name))].sort();
  for (const name of names) {
    const parts = all.filter((i) => i.topic.name === name);
    const base = own.get(name);
    const newest = parts
      .map((p) => p.topic)
      .sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""));
    const every = [...(base ? [base] : []), ...newest];
    const description = every.find((t) => t.description)?.description ?? "";
    const overflowed = target.filter(
      (t) =>
        t.name !== name &&
        t.description === description &&
        inFamily(name, t.name),
    );
    const notes = [...(base?.notes ?? [])];
    for (const line of parts.flatMap((p) => p.topic.notes)) {
      if (holds(notes, line)) continue;
      if (overflowed.some((t) => holds(t.notes, line))) continue;
      // The same text without a tag gives way to the tagged line.
      const bare = tagged(line) ? notes.indexOf(noteText(line)) : -1;
      if (bare === -1) notes.push(line);
      else notes[bare] = line;
    }
    merged.set(name, {
      topic: {
        name,
        description,
        always: every.some((t) => t.always),
        modified: every.map((t) => t.modified).reduce(latest, null),
        notes,
      },
      from: new Set(parts.map((p) => p.key)),
      overflowOf: null,
      dropped: [
        ...new Set(
          every.map((t) => t.description).filter((d) => d && d !== description),
        ),
      ],
    });
  }
  for (const name of names) overflow(name, own, merged);
  return [...merged.values()]
    .filter((m) => m.topic.notes.length > 0)
    .map((m) => ({
      topic: m.topic,
      report: {
        name: m.topic.name,
        before: own.get(m.topic.name)?.notes.length ?? 0,
        after: m.topic.notes.length,
        from: [...m.from].sort(),
        overflowOf: m.overflowOf,
        droppedDescriptions: m.dropped,
      },
    }));
}

/** Moves the notes of `name` that do not fit into its siblings. */
function overflow(
  name: string,
  own: Map<string, Topic>,
  merged: Map<string, Merged>,
): void {
  const full = merged.get(name) as Merged;
  const { topic } = full;
  const keep = Math.max(TOPIC_NOTES_MAX, own.get(name)?.notes.length ?? 0);
  let rest = topic.notes.slice(keep);
  if (rest.length === 0) return;
  full.topic = { ...topic, notes: topic.notes.slice(0, keep) };
  for (let n = 2; rest.length > 0; n++) {
    const next = sibling(name, n);
    const there = merged.get(next)?.topic ?? own.get(next);
    // A topic with another description is not an overflow of this one.
    if (there && there.description !== topic.description) continue;
    const room = Math.max(0, TOPIC_NOTES_MAX - (there?.notes.length ?? 0));
    if (room === 0) continue;
    merged.set(next, {
      topic: {
        ...(there ?? { ...topic, notes: [] }),
        name: next,
        always: topic.always || (there?.always ?? false),
        notes: [...(there?.notes ?? []), ...rest.slice(0, room)],
      },
      from: new Set([...(merged.get(next)?.from ?? []), ...full.from]),
      overflowOf: name,
      dropped: merged.get(next)?.dropped ?? [],
    });
    rest = rest.slice(room);
  }
}

/** The lines of `before` that `after` does not hold under the same topic. */
export const lostNotes = (
  before: readonly Topic[],
  after: readonly Topic[],
): string[] =>
  before.flatMap((t) =>
    t.notes.filter(
      (line) =>
        !after.some((a) => inFamily(t.name, a.name) && holds(a.notes, line)),
    ),
  );

/** Whether a written topic does not read back as planned. */
export const differs = (planned: Topic, read: Topic | undefined): boolean =>
  !read ||
  read.description !== planned.description ||
  read.always !== planned.always ||
  read.notes.length !== planned.notes.length ||
  read.notes.some((n, i) => n !== planned.notes[i]);
