// The commits the worktree and branch sweep saves before it deletes a branch or
// a detached HEAD: each under a ref of its own outside refs/heads, so that git's
// garbage collection cannot take it. No sweep reads these refs as branches, and
// none pushes them. A ref points to a tag object that says who saved it and
// when; only such refs expire.
import { git } from "./sweep-facts.ts";

export const SWEPT_REFS = "refs/agentbus/swept/";
export const SAVED_DAYS = 30;
const DAY_MS = 86_400_000;
const TAG = "agentbus-swept";
const TAGGER_EMAIL = "<sweep@agentbus.invalid>";

export type SavedCommit = {
  /** The branch's name; the worktree's folder for a detached HEAD. */
  name: string;
  folder: string;
  /** Where the removed worktree was; null when there was none. */
  path: string | null;
  sha: string;
  detached: boolean;
};

export type Saved = SavedCommit & {
  ref: string;
  /** Epoch ms. */
  savedAt: number;
};

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** One ref component, so that `a` and `a/b` cannot collide as ref paths. */
const component = (name: string) =>
  name.replaceAll("%", "%25").replaceAll("/", "%2F");

/** The refs the sweep wrote in `repo`, each with the tag object it points to. */
async function readSaved(
  repo: string,
): Promise<{ object: string; entry: Saved }[]> {
  const fields = [
    "%(refname)",
    "%(symref)",
    "%(objectname)",
    "%(tag)",
    "%(taggeremail)",
    "%(taggerdate:unix)",
    "%(*objecttype)",
    "%(*objectname)",
    "%(contents)",
  ];
  const out = (
    await git(repo, [
      "for-each-ref",
      `--format=${fields.join("%00")}%00`,
      SWEPT_REFS,
    ])
  ).split("\0");
  const saved: { object: string; entry: Saved }[] = [];
  for (let i = 0; i + fields.length <= out.length; i += fields.length) {
    const [
      first = "",
      symref,
      object = "",
      tag,
      tagger,
      time,
      type,
      sha = "",
      body = "",
    ] = out.slice(i, i + fields.length);
    const ref = first.replace(/^\n/, "");
    if (symref !== "" || tag !== TAG || tagger !== TAGGER_EMAIL) continue;
    if (type !== "commit" || !ref.endsWith(`/${sha}`)) continue;
    let data: Partial<SavedCommit>;
    try {
      data = JSON.parse(body);
    } catch {
      continue;
    }
    const { name, folder, path, detached } = data;
    if (typeof name !== "string" || typeof folder !== "string") continue;
    const entry = {
      ref,
      sha,
      savedAt: Number(time) * 1000,
      name,
      folder,
      path: typeof path === "string" ? path : null,
      detached: detached === true,
    };
    saved.push({ object, entry });
  }
  return saved;
}

/** The refs the sweep wrote in `repo`. */
export const listSaved = async (repo: string): Promise<Saved[]> =>
  (await readSaved(repo)).map((s) => s.entry);

/**
 * Keeps a commit alive under a ref of its own and reads it back; rejects when
 * that cannot be done. It never writes over a ref: one an earlier sweep wrote
 * today for the same name and commit serves as well.
 */
export async function saveCommit(
  repo: string,
  { name, folder, path, sha, detached }: SavedCommit,
  now: number,
): Promise<string> {
  const day = new Date(now).toISOString().slice(0, 10);
  const ref = `${SWEPT_REFS}${day}/${component(name)}/${sha}`;
  const tag = [
    `object ${sha}`,
    "type commit",
    `tag ${TAG}`,
    `tagger agentbus sweep ${TAGGER_EMAIL} ${Math.floor(now / 1000)} +0000`,
    "",
    JSON.stringify({ name, folder, path, detached }),
    "",
  ].join("\n");
  const object = (await git(repo, ["mktag"], tag)).trim();
  // An empty old value: the ref must not exist yet.
  const failed = await git(repo, [
    "update-ref",
    "--no-deref",
    ref,
    object,
    "",
  ]).then(() => null, message);
  const written = (await listSaved(repo)).find((s) => s.ref === ref);
  if (written?.sha !== sha) {
    const why = failed ? `: ${failed}` : "";
    throw new Error(
      `the commit could not be saved under ${ref}, so nothing was deleted${why}`,
    );
  }
  return ref;
}

/** Deletes the sweep's refs saved more than 30 days ago; returns them. */
export async function expireSaved(
  repo: string,
  now: number,
): Promise<string[]> {
  const gone: string[] = [];
  for (const { object, entry } of await readSaved(repo)) {
    const { ref, savedAt } = entry;
    if (now - savedAt <= SAVED_DAYS * DAY_MS) continue;
    // Only while it is still what was read; a failure keeps it.
    await git(repo, ["update-ref", "--no-deref", "-d", ref, object]).then(
      () => gone.push(ref),
      () => {},
    );
  }
  return gone;
}
