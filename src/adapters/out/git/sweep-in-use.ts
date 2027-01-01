// Which live processes use a folder, for the worktree sweep: working directory,
// open and mapped files, mounts, and paths named on the command line (Linux
// `/proc`). It only reads. Whatever cannot be told keeps the folder.
import { readdir, readFile, readlink, realpath } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

/** One line of a `mountinfo` table. */
type Mount = {
  /** The filesystem, as `major:minor`. */
  dev: string;
  /** The path inside that filesystem which is mounted. */
  root: string;
  /** Where it is mounted, as the process sees it. */
  point: string;
};

export type ProcessSeen = {
  pid: number;
  /** The program's name, never its command line. */
  program: string;
  cwd: string | null;
  /** Open and mapped files, absolute. */
  files: string[];
  /** The command line, to look for a folder's path in; never reported. */
  args: string[];
  /** The paths the command line names, made absolute, symlinks resolved. */
  named: string[];
  /** Its mount table, which every user may read: a container shows in it. */
  mounts: Mount[];
};

type Process = { pid: number; program: string };

/** One reading of `/proc`, to ask about any number of folders. */
export type ProcessScan =
  | {
      processes: ProcessSeen[];
      /** This user's processes that could not be inspected. */
      blind: Process[];
      /** How many processes of other users could not be inspected. */
      unread?: number;
      /** The sweep's own mounts, to place a folder on its filesystem. */
      mounts?: Mount[];
    }
  | { unknown: string };

export type ScanOptions = {
  /** Another `/proc`, for tests. */
  proc?: string;
  /** Whose processes must be inspectable; this process's user when not given. */
  uid?: number;
  /** Pids to leave out: the sweep's own git children. */
  exclude?: ReadonlySet<number>;
};

/**
 * System helpers that run as the user and cannot be inspected. Without them one
 * ssh agent or SSH login would keep every folder. What can be read of them, the
 * command line and the mounts, still keeps a folder they name.
 */
const UNINSPECTABLE_HELPERS = new Set([
  // The user's service manager; its services are processes of their own.
  "systemd",
  "(sd-pam)",
  "ssh-agent",
  "gpg-agent",
  "fusermount",
  "fusermount3",
  // The server side of an SSH login; its shell is a process of its own.
  "sshd",
  "sshd-session",
  // `gnome-keyring-daemon`, cut to the kernel's 15 characters.
  "gnome-keyring-d",
]);
/** Processes read at once: more could run out of file descriptors. */
const BATCH = 8;
/** What the kernel adds to the path of a removed file or folder. */
const DELETED = / \(deleted\)$/;
/** What splits the paths inside one argument, such as a shell script. */
const BETWEEN_PATHS = /[\s'"`;:,&|()<>{}=]+/;
/** What may follow a folder's path in an argument; anything else is its name. */
const AFTER_PATH = /^$|^[/\s'"`;:,&|()<>{}[\]=]/;

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code;
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const gone = (error: unknown) =>
  codeOf(error) === "ENOENT" || codeOf(error) === "ESRCH";
const forbidden = (error: unknown) =>
  codeOf(error) === "EACCES" || codeOf(error) === "EPERM";

/** `fallback` when what is read has gone; any other failure rejects. */
const unlessGone = <T>(read: Promise<T>, fallback: T): Promise<T> =>
  read.catch((error) => {
    if (gone(error)) return fallback;
    throw error;
  });

async function openFiles(dir: string): Promise<string[]> {
  const fd = join(dir, "fd");
  const files: string[] = [];
  for (const name of await unlessGone(readdir(fd), [])) {
    // Sockets and pipes read as `socket:[1]`.
    const target = await unlessGone(readlink(join(fd, name)), "");
    if (target.startsWith("/")) files.push(target);
  }
  return files;
}

async function mappedFiles(dir: string): Promise<string[]> {
  const maps = await unlessGone(readFile(join(dir, "maps"), "utf8"), "");
  return maps.split("\n").flatMap((line) => {
    // Nothing before the path holds a `/`; the path may hold spaces.
    const start = line.indexOf("/");
    return start < 0 ? [] : [line.slice(start)];
  });
}

/** The absolute form of every path the arguments may name. */
async function namedPaths(
  args: readonly string[],
  cwd: string | null,
  resolved: Map<string, Promise<string>>,
): Promise<string[]> {
  const words = new Set(
    args.flatMap((arg) => [arg, ...arg.split(BETWEEN_PATHS)]),
  );
  const named: string[] = [];
  for (const word of words) {
    if (word === "" || (!word.startsWith("/") && cwd === null)) continue;
    const path = resolve(cwd ?? "/", word);
    // A bare word is a name in the working directory, not worth a system call.
    if (!word.includes("/")) {
      named.push(path);
      continue;
    }
    let real = resolved.get(path);
    if (!real) {
      // What is no file is kept as written.
      real = realpath(path).catch(() => path);
      resolved.set(path, real);
    }
    named.push(path, await real);
  }
  return named;
}

/** The kernel writes a space, tab, newline or backslash of a path as `\ooo`. */
const unescaped = (path: string) =>
  path.replace(/\\([0-7]{3})/g, (_, code) =>
    String.fromCharCode(Number.parseInt(code, 8)),
  );

const parseMounts = (table: string): Mount[] =>
  table.split("\n").flatMap((line) => {
    const [, , dev, root, point] = line.split(" ");
    if (!dev || !root || !point) return [];
    // A removed folder's root ends in `//deleted`.
    const inFilesystem = unescaped(root).replace(/\/\/deleted$/, "");
    return [{ dev, root: inFilesystem, point: unescaped(point) }];
  });

/** A process's mounts; none when it has gone. */
const mountsOf = async (dir: string): Promise<Mount[]> =>
  parseMounts(
    await readFile(join(dir, "mountinfo"), "utf8").catch((error) => {
      // A process that is exiting has no mounts left to list: `EINVAL`.
      if (gone(error) || codeOf(error) === "EINVAL") return "";
      throw error;
    }),
  );

/**
 * One process; null when it is gone or a zombie, which holds nothing. `refused`
 * when it does not let all of itself be read.
 */
async function readProcess(
  proc: string,
  pid: number,
  uid: number | undefined,
  resolved: Map<string, Promise<string>>,
): Promise<{ seen: ProcessSeen; own: boolean; refused: boolean } | null> {
  const dir = join(proc, String(pid));
  const status = await unlessGone(readFile(join(dir, "status"), "utf8"), null);
  if (status === null || /^State:\s*[ZX]/m.test(status)) return null;
  const program = (/^Name:\t(.*)$/m.exec(status)?.[1] ?? "?").replace(
    /\p{Cc}/gu,
    "?",
  );
  const uids = /^Uid:(.*)$/m.exec(status)?.[1]?.trim().split(/\s+/) ?? [];
  // A status that does not say whose it is counts as this user's.
  const own = uids.length === 0 || uids.includes(String(uid));

  let refused = false;
  const inspect = <T>(read: Promise<T>, fallback: T): Promise<T> =>
    read.catch((error) => {
      if (!forbidden(error)) throw error;
      refused = true;
      return fallback;
    });
  const cwd = await inspect(unlessGone(readlink(join(dir, "cwd")), null), null);
  const files = [
    ...(await inspect(openFiles(dir), [])),
    ...(await inspect(mappedFiles(dir), [])),
  ];
  // Every user may read this one.
  const cmdline = await unlessGone(readFile(join(dir, "cmdline"), "utf8"), "");
  const args = cmdline.split("\0").filter((arg) => arg !== "");
  const named = await namedPaths(args, cwd, resolved);
  const mounts = await inspect(mountsOf(dir), []);
  return {
    seen: { pid, program, cwd, files, args, named, mounts },
    own,
    refused,
  };
}

/** Reads every process once. It never rejects: a failure reads as unknown. */
export async function readProcesses({
  proc,
  uid = process.getuid?.(),
  exclude,
}: ScanOptions = {}): Promise<ProcessScan> {
  if (proc === undefined && process.platform !== "linux") {
    return { unknown: "this platform has no /proc" };
  }
  const root = proc ?? "/proc";
  try {
    const pids = (await readdir(root))
      .filter((name) => /^\d+$/.test(name))
      .map(Number);
    if (pids.length === 0) return { unknown: `${root} lists no process` };
    const mounts = parseMounts(
      await readFile(join(root, "self", "mountinfo"), "utf8"),
    );
    let unread = 0;
    const wanted = pids.filter((pid) => !exclude?.has(pid));
    const resolved = new Map<string, Promise<string>>();
    const processes: ProcessSeen[] = [];
    const blind: Process[] = [];
    for (let i = 0; i < wanted.length; i += BATCH) {
      const read = await Promise.all(
        wanted
          .slice(i, i + BATCH)
          .map((pid) => readProcess(root, pid, uid, resolved)),
      );
      for (const found of read) {
        if (!found) continue;
        processes.push(found.seen);
        const { pid, program } = found.seen;
        if (!found.refused) continue;
        if (!found.own) unread++;
        else if (!UNINSPECTABLE_HELPERS.has(program)) {
          blind.push({ pid, program });
        }
      }
    }
    return { processes, blind, unread, mounts };
  } catch (error) {
    return { unknown: `${root} could not be read: ${message(error)}` };
  }
}

/** Whether one argument holds `dir` as a whole path, not as the start of one. */
function mentions(arg: string, dir: string): boolean {
  for (let at = arg.indexOf(dir); at >= 0; at = arg.indexOf(dir, at + 1)) {
    if (AFTER_PATH.test(arg.slice(at + dir.length))) return true;
  }
  return false;
}

/** Whether `path` is `dir` or below it. */
const within = (path: string, dir: string) =>
  path === dir || path.startsWith(dir === "/" ? "/" : `${dir}/`);

/**
 * The filesystem a path is on and its path inside it, from the longest mount
 * point above it; of two at one point, the later one covers the other.
 */
function onFilesystem(mounts: readonly Mount[], path: string) {
  let best: Mount | undefined;
  for (const mount of mounts) {
    if (!within(path, mount.point)) continue;
    if (!best || mount.point.length >= best.point.length) best = mount;
  }
  return (
    best && {
      dev: best.dev,
      path: join(best.root, relative(best.point, path)),
    }
  );
}

/** Why the folder `dir` must stay, or null when no process is seen to use it. */
export async function whyInUse(
  scan: ProcessScan,
  dir: string,
): Promise<string | null> {
  const cannotTell = (why: string) =>
    `cannot tell whether it is in use: ${why}`;
  if ("unknown" in scan) return cannotTell(scan.unknown);
  const path = resolve(dir);
  let real: string;
  try {
    real = await realpath(path);
  } catch (error) {
    if (!gone(error)) return cannotTell(message(error));
    real = path;
  }
  // `/proc` links give real paths; a command line may give either.
  const forms = [...new Set([path, real])];
  const inside = (file: string) =>
    forms.some((form) => {
      const bare = file.replace(DELETED, "");
      return bare === form || file.startsWith(`${form}/`);
    });
  const at = scan.mounts && onFilesystem(scan.mounts, real);
  if (scan.mounts && !at) return cannotTell("its filesystem is not listed");
  // A mount of a folder above it is not counted: every process has `/`.
  const mounted = ({ dev, root, point }: Mount) =>
    inside(point) || (dev === at?.dev && within(root, at.path));
  const user = scan.processes.find(
    ({ cwd, files, args, named, mounts }) =>
      (cwd !== null && inside(cwd)) ||
      files.some(inside) ||
      named.some(inside) ||
      mounts.some(mounted) ||
      // A path with spaces, which the split into words breaks up.
      args.some((arg) => forms.some((form) => mentions(arg, form))),
  );
  if (user) return `in use by ${user.program} (pid ${user.pid})`;
  const [hidden] = scan.blind;
  return hidden
    ? cannotTell(`${hidden.program} (pid ${hidden.pid}) cannot be inspected`)
    : null;
}
