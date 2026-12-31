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
  /** Only a reflog held it: a branch's tip is restored before it. */
  reflog?: boolean;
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

const refFor = (savedAt: number, name: string, sha: string) => {
  const day = new Date(savedAt).toISOString().slice(0, 10);
  return `${SWEPT_REFS}${day}/${component(name)}/${sha}`;
};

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
    const { name, folder, path, detached, reflog } = data;
    if (typeof name !== "string" || typeof folder !== "string") continue;
    const entry = {
      ref,
      sha,
      savedAt: Number(time) * 1000,
      name,
      folder,
      path: typeof path === "string" ? path : null,
      detached: detached === true,
      ...(reflog === true && { reflog }),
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
  { name, folder, path, sha, detached, reflog }: SavedCommit,
  now: number,
): Promise<string> {
  const ref = refFor(now, name, sha);
  const tag = [
    `object ${sha}`,
    "type commit",
    `tag ${TAG}`,
    `tagger agentbus sweep ${TAGGER_EMAIL} ${Math.floor(now / 1000)} +0000`,
    "",
    JSON.stringify({ name, folder, path, detached, reflog }),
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

const quoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

/** The sha of a local branch, or undefined when there is none. */
async function branchSha(
  repo: string,
  branch: string,
): Promise<string | undefined> {
  const ref = `refs/heads/${branch}`;
  // The pattern also matches the branches below `ref`.
  const out = await git(repo, [
    "for-each-ref",
    "--format=%(objectname) %(refname)",
    ref,
  ]);
  const found = out.split("\n").find((line) => line.split(" ")[1] === ref);
  return found?.split(" ")[0];
}

/** Puts one saved commit back as a branch, only where there is no branch. */
async function restoreOne(
  repo: string,
  saved: Saved,
): Promise<{ ok: boolean; lines: string[] }> {
  const { ref, sha, path } = saved;
  const branch = saved.detached ? `agent/${saved.folder}` : saved.name;
  const inRepo = `git -C ${quoted(repo)}`;
  const elsewhere = `${inRepo} branch <new-name> ${quoted(`${ref}^{commit}`)}`;
  const current = await branchSha(repo, branch);
  const at = `at ${sha.slice(0, 7)} in ${repo}`;
  if (current !== undefined && current !== sha) {
    const lines = [
      `not restored: branch ${branch} already exists at ${current.slice(0, 7)} in ${repo}, and it is not changed`,
      `the saved commit is ${ref}; to put it on another branch: ${elsewhere}`,
    ];
    return { ok: false, lines };
  }
  if (current === undefined) {
    // An empty old value: never over a branch made meanwhile.
    const args = ["update-ref", "--no-deref", `refs/heads/${branch}`, sha, ""];
    const failed = await git(repo, args).then(() => null, message);
    if (failed !== null) {
      const lines = [
        `not restored: ${branch} could not be created in ${repo}: ${failed}`,
        `the saved commit is ${ref}; to put it on another branch: ${elsewhere}`,
      ];
      return { ok: false, lines };
    }
  }
  const where = path === null ? "<folder>" : quoted(path);
  const lines = [
    current === undefined
      ? `restored branch ${branch} ${at}`
      : `branch ${branch} is already ${at}`,
    `add its worktree again: ${inRepo} worktree add ${where} ${quoted(branch)}`,
    ...(branch.startsWith("agent/")
      ? [`${branch} can be swept again after its grace period`]
      : []),
  ];
  return { ok: true, lines };
}

/**
 * Restores, in each of `repos`, the newest commit saved under `wanted`: a
 * branch name, a worktree folder or a full saved ref. The other commits saved
 * under it are listed.
 */
export async function restoreSaved(
  repos: readonly string[],
  wanted: string,
): Promise<{ ok: boolean; lines: string[] }> {
  let ok = true;
  let found = false;
  const lines: string[] = [];
  const unread: string[] = [];
  for (const repo of repos) {
    let all: Saved[];
    try {
      all = await listSaved(repo);
    } catch (error) {
      unread.push(`${repo} could not be read: ${message(error)}`);
      continue;
    }
    const [newest, ...older] = all
      .filter((s) =>
        [s.ref, s.name, s.folder, `agent/${s.folder}`].includes(wanted),
      )
      // A tip before what only a reflog held; of one sweep, the branch before
      // the detached HEAD.
      .sort(
        (a, b) =>
          Number(a.reflog ?? false) - Number(b.reflog ?? false) ||
          b.savedAt - a.savedAt ||
          Number(a.detached) - Number(b.detached),
      );
    if (!newest) continue;
    found = true;
    const restored = await restoreOne(repo, newest);
    ok &&= restored.ok;
    lines.push(...restored.lines);
    const shown = new Set([newest.sha]);
    for (const { sha, ref } of older) {
      if (shown.has(sha)) continue;
      shown.add(sha);
      lines.push(`also saved: ${sha.slice(0, 7)} under ${ref}`);
    }
  }
  if (!found) {
    return { ok: false, lines: [`nothing is saved as ${wanted}`, ...unread] };
  }
  return { ok, lines: [...lines, ...unread] };
}

/**
 * Deletes the sweep's refs saved more than 30 days ago; returns them. A ref
 * whose date is missing or does not match its name stays.
 */
export async function expireSaved(
  repo: string,
  now: number,
): Promise<string[]> {
  const gone: string[] = [];
  for (const { object, entry } of await readSaved(repo)) {
    const { ref, sha, name, savedAt } = entry;
    const dated = savedAt > 0 && !Number.isNaN(new Date(savedAt).getTime());
    if (!dated || ref !== refFor(savedAt, name, sha)) continue;
    if (now - savedAt <= SAVED_DAYS * DAY_MS) continue;
    // Only while it is still what was read; a failure keeps it.
    await git(repo, ["update-ref", "--no-deref", "-d", ref, object]).then(
      () => gone.push(ref),
      () => {},
    );
  }
  return gone;
}
