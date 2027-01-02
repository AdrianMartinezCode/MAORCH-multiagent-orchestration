import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  readProcesses,
  whyInUse as useOf,
} from "../src/adapters/out/git/sweep-in-use.ts";

// Which live processes keep a worktree from being swept.

const ME = 1000;
const SECRET = "--token=s3cr3t-hunter2";
const asRoot = process.getuid?.() === 0;

type Fake = {
  name?: string;
  state?: string;
  uid?: number;
  cwd?: string;
  fds?: string[];
  maps?: string[];
  args?: string[];
  /** Mounts besides the `/` every process has. */
  mounts?: Mount[];
};

/** One line of a mountinfo table; paths are escaped as the kernel writes them. */
type Mount = { dev?: string; root: string; point: string };

const SLASH: Mount = { root: "/", point: "/" };

const mountinfo = (mounts: Mount[]) =>
  mounts
    .map(
      ({ dev = "8:1", root, point }, n) =>
        `${20 + n} 1 ${dev} ${root} ${point} rw - ext4 /dev/sda1 rw\n`,
    )
    .join("");

let root: string;
let proc: string;
/** The folder asked about. */
let wt: string;
/** A folder no test asks about. */
let other: string;
let locked: string[];

function fake(pid: number, spec: Fake = {}) {
  const dir = join(proc, String(pid));
  mkdirSync(join(dir, "fd"), { recursive: true });
  const uid = spec.uid ?? ME;
  writeFileSync(
    join(dir, "status"),
    `Name:\t${spec.name ?? "node"}\nState:\t${spec.state ?? "S (sleeping)"}\n` +
      `Uid:\t${uid}\t${uid}\t${uid}\t${uid}\n`,
  );
  symlinkSync(spec.cwd ?? other, join(dir, "cwd"));
  ["socket:[1]", ...(spec.fds ?? [])].forEach((target, n) => {
    symlinkSync(target, join(dir, "fd", String(n)));
  });
  writeFileSync(
    join(dir, "maps"),
    (spec.maps ?? [])
      .map((path) => `7f00-7f01 r-xp 00000000 08:01 12    ${path}\n`)
      .join(""),
  );
  writeFileSync(
    join(dir, "cmdline"),
    (spec.args ?? ["node"]).map((arg) => `${arg}\0`).join(""),
  );
  writeFileSync(
    join(dir, "mountinfo"),
    mountinfo([SLASH, ...(spec.mounts ?? [])]),
  );
  return dir;
}

/** The sweep's own mount table. */
function ownMounts(...more: Mount[]) {
  mkdirSync(join(proc, "self"), { recursive: true });
  writeFileSync(join(proc, "self", "mountinfo"), mountinfo([SLASH, ...more]));
}

function lockFds(pid: number) {
  const fds = join(proc, String(pid), "fd");
  chmodSync(fds, 0o000);
  locked.push(fds);
}

const scan = () => readProcesses({ proc, uid: ME });
const use = async (dir = wt) => useOf(await scan(), dir);

function expectUse(reason: string | null, pid: number, name = "node") {
  expect(reason).toMatch(/in use by/);
  expect(reason).toContain(name);
  expect(reason).toContain(String(pid));
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-in-use-")));
  proc = join(root, "proc");
  wt = join(root, "wt");
  other = join(root, "other");
  for (const dir of [proc, join(wt, "sub"), other]) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(join(wt, "sub", "file"), "x");
  ownMounts();
  locked = [];
});

afterEach(() => {
  for (const dir of locked) chmodSync(dir, 0o700);
  rmSync(root, { recursive: true, force: true });
});

describe("useOf: how a process uses a folder", () => {
  it.each<[string, () => Fake]>([
    ["its cwd is the folder", () => ({ cwd: wt })],
    ["its cwd is below the folder", () => ({ cwd: join(wt, "sub") })],
    ["it has a file open below it", () => ({ fds: [join(wt, "sub/file")] })],
    [
      "it has a file mapped below it",
      () => ({ maps: [join(wt, "my lib dir/lib.so")] }),
    ],
    ["an argument is the folder's path", () => ({ args: ["node", wt] })],
    [
      "an option's value is a path below it",
      () => ({ args: ["node", `--cwd=${wt}/sub`] }),
    ],
    [
      "a script string names it",
      () => ({ args: ["sh", "-c", `cd ${wt} && npm run dev`] }),
    ],
    [
      "a relative argument names it from the cwd",
      () => ({ cwd: root, args: ["node", "wt"] }),
    ],
  ])("says in use when %s", async (_name, spec) => {
    fake(4242, spec());

    expectUse(await use(), 4242);
  });

  it("resolves a relative argument with a slash against the cwd", async () => {
    fake(4343, { cwd: root, args: ["node", "wt/sub/file"] });

    expectUse(await use(join(wt, "sub")), 4343);
  });

  it("reports the program and pid, never the command line", async () => {
    fake(4242, { args: ["node", wt, SECRET] });

    const reason = await use();

    expectUse(reason, 4242);
    expect(reason).not.toContain("s3cr3t-hunter2");
  });

  it("says null when no process touches the folder", async () => {
    fake(4242);

    expect(await use()).toBeNull();
  });

  it("ignores the entries of proc that are not pids", async () => {
    fake(4242);
    symlinkSync(wt, join(proc, "self", "cwd"));
    writeFileSync(join(proc, "meminfo"), "MemTotal: 1 kB\n");

    expect(await use()).toBeNull();
  });

  it("answers for two folders from one scan", async () => {
    fake(4242, { cwd: wt });
    fake(4343, { cwd: other, name: "vite" });
    const seen = await scan();

    expectUse(await useOf(seen, wt), 4242);
    expectUse(await useOf(seen, other), 4343, "vite");
    expect(await useOf(seen, join(root, "unused"))).toBeNull();
  });
});

describe("useOf: symlinks, prefixes, deleted entries and exclude", () => {
  const linkToWt = () => {
    const link = join(root, "link");
    symlinkSync(wt, link);
    return link;
  };

  it("matches a folder given as a symlink to where the cwd is", async () => {
    fake(4242, { cwd: wt });

    expectUse(await use(linkToWt()), 4242);
  });

  it("matches an argument that names the folder through a symlink", async () => {
    const link = linkToWt();
    fake(4242, { args: ["node", join(link, "sub/file")] });

    expectUse(await use(), 4242);
  });

  it("matches a script string that names the folder through a symlink", async () => {
    const link = linkToWt();
    fake(4242, { args: ["sh", "-c", `cd ${link} && npm run dev`] });

    expectUse(await use(), 4242);
  });

  it.each(["-2", ".bak", "x"])(
    "does not take the sibling wt%s for the folder",
    async (suffix) => {
      const sibling = `${wt}${suffix}`;
      mkdirSync(sibling);
      fake(1, { cwd: sibling });
      fake(2, { fds: [join(sibling, "f")] });
      fake(3, { maps: [join(sibling, "lib.so")] });
      fake(4, {
        args: ["sh", sibling, `--cwd=${sibling}/x`, `cd ${sibling} && ls`],
      });

      expect(await use()).toBeNull();
    },
  );

  it("matches a cwd that the kernel marks as deleted", async () => {
    fake(4242, { cwd: `${wt} (deleted)` });

    expectUse(await use(), 4242);
  });

  it("ignores an excluded pid", async () => {
    fake(4242, { cwd: wt });

    const seen = await readProcesses({
      proc,
      uid: ME,
      exclude: new Set([4242]),
    });

    expect(await useOf(seen, wt)).toBeNull();
  });
});

describe("useOf: processes that cannot be inspected", () => {
  it("ignores a process that vanished while being read", async () => {
    fake(4242);
    mkdirSync(join(proc, "4343"));

    expect(await use()).toBeNull();
  });

  it.skipIf(asRoot)(
    "ignores a zombie even with an unreadable fd folder",
    async () => {
      fake(4242, { state: "Z (zombie)" });
      lockFds(4242);

      expect(await use()).toBeNull();
    },
  );

  it.skipIf(asRoot)(
    "cannot tell when this user's process is unreadable",
    async () => {
      fake(4242, { name: "postgres", args: ["postgres", SECRET] });
      lockFds(4242);

      const reason = await use();

      expect(reason).toMatch(/cannot tell/);
      expect(reason).toContain("postgres");
      expect(reason).toContain("4242");
      expect(reason).not.toContain("s3cr3t-hunter2");
    },
  );

  it.skipIf(asRoot)(
    "gives the in-use reason over an unreadable process",
    async () => {
      fake(4242, { name: "postgres" });
      lockFds(4242);
      fake(4343, { cwd: wt });

      expectUse(await use(), 4343);
    },
  );

  it.skipIf(asRoot)(
    "does not mind another user's unreadable process",
    async () => {
      fake(4242, { uid: 0 });
      lockFds(4242);

      expect(await use()).toBeNull();
    },
  );

  it.skipIf(asRoot)(
    "counts the command line of another user's unreadable process",
    async () => {
      fake(4242, { uid: 0, args: ["node", wt] });
      lockFds(4242);

      expectUse(await use(), 4242);
    },
  );

  it
    .skipIf(asRoot)
    .each(["systemd", "(sd-pam)", "ssh-agent", "gpg-agent", "fusermount3"])(
    "does not mind this user's unreadable %s",
    async (name) => {
      fake(4242, { name });
      lockFds(4242);

      expect(await use()).toBeNull();
    },
  );

  it.skipIf(asRoot).each(["sshd", "sshd-session", "gnome-keyring-d"])(
    "does not mind this user's unreadable %s",
    async (name) => {
      fake(4242, { name });
      lockFds(4242);

      expect(await use()).toBeNull();
    },
  );

  it.skipIf(asRoot)(
    "says in use when an unreadable sshd's command line names the folder",
    async () => {
      fake(4242, { name: "sshd", args: ["sshd", wt] });
      lockFds(4242);

      expectUse(await use(), 4242, "sshd");
    },
  );

  it.skipIf(asRoot)(
    "says in use when an unreadable sshd's mounts name the folder",
    async () => {
      fake(4242, { name: "sshd", mounts: [{ root: wt, point: "/app" }] });
      lockFds(4242);

      expectUse(await use(), 4242, "sshd");
    },
  );

  it.skipIf(asRoot)(
    "counts the unreadable processes of other users as unread",
    async () => {
      fake(1, { uid: 0 });
      fake(2, { uid: 33 });
      fake(3, { uid: 0 });
      fake(4, { name: "ssh-agent" });
      for (const pid of [1, 2, 4]) lockFds(pid);

      expect(await scan()).toHaveProperty("unread", 2);
    },
  );

  it.skipIf(asRoot)("cannot tell when a maps file is unreadable", async () => {
    const maps = join(fake(4242), "maps");
    chmodSync(maps, 0o000);

    expect(await use()).toMatch(/cannot tell.*4242/);
  });

  it("cannot tell when a maps file fails to read", async () => {
    const dir = fake(4242);
    rmSync(join(dir, "maps"));
    mkdirSync(join(dir, "maps"));

    const seen = await scan();

    expect(seen).toHaveProperty("unknown");
    expect(await useOf(seen, wt)).toMatch(/cannot tell/);
  });

  it("cannot tell when proc does not exist", async () => {
    const seen = await readProcesses({ proc: join(root, "none"), uid: ME });

    expect(seen).toHaveProperty("unknown");
    expect(await useOf(seen, wt)).toMatch(/cannot tell/);
  });

  it("cannot tell when proc lists no process", async () => {
    writeFileSync(join(proc, "meminfo"), "MemTotal: 1 kB\n");

    const seen = await scan();

    expect(seen).toHaveProperty("unknown");
    expect(await useOf(seen, wt)).toMatch(/cannot tell/);
  });
});

describe("useOf: mounts of the folder", () => {
  it.skipIf(asRoot)(
    "says in use when another user's unreadable process mounts the folder",
    async () => {
      fake(4242, {
        uid: 0,
        name: "postgres",
        mounts: [{ root: wt, point: "/app" }],
      });
      lockFds(4242);

      expectUse(await use(), 4242, "postgres");
    },
  );

  it("says in use when a process mounts a folder below it", async () => {
    fake(4242, { mounts: [{ root: join(wt, "sub"), point: "/app" }] });

    expectUse(await use(), 4242);
  });

  it("says null for the same path mounted from another device", async () => {
    fake(4242, { mounts: [{ dev: "8:9", root: wt, point: "/app" }] });

    expect(await use()).toBeNull();
  });

  it.each<[string, () => string]>([
    ["a parent of the folder", () => root],
    ["the root of the filesystem", () => "/"],
  ])("says null when a process mounts %s", async (_name, mounted) => {
    fake(4242, { mounts: [{ root: mounted(), point: "/app" }] });

    expect(await use()).toBeNull();
  });

  it("finds a mount of a folder on a separate filesystem", async () => {
    ownMounts({ dev: "8:2", root: "/", point: root });
    fake(4242, { mounts: [{ dev: "8:2", root: "/wt", point: "/app" }] });

    expectUse(await use(), 4242);
  });

  it("reads an escaped space in a mount's root", async () => {
    const spaced = join(root, "my wt");
    mkdirSync(spaced);
    fake(4242, {
      mounts: [{ root: spaced.replaceAll(" ", "\\040"), point: "/app" }],
    });

    expectUse(await use(spaced), 4242);
  });

  it("matches a mount's root that the kernel marks as deleted", async () => {
    fake(4242, { mounts: [{ root: `${wt}//deleted`, point: "/app" }] });

    expectUse(await use(), 4242);
  });

  it.each<[string, () => string]>([
    ["is the folder", () => wt],
    ["is inside the folder", () => join(wt, "sub")],
  ])("says in use when a mount point %s", async (_name, point) => {
    fake(4242, {
      mounts: [{ dev: "8:9", root: "/volume", point: point() }],
    });

    expectUse(await use(), 4242);
  });

  it("cannot tell without the sweep's own mount table", async () => {
    rmSync(join(proc, "self"), { recursive: true });
    fake(4242);

    expect(await use()).toMatch(/cannot tell/);
  });
});

describe.runIf(process.platform === "linux")("useOf on the real /proc", () => {
  async function withChild(run: (pid: number) => Promise<void>) {
    const child = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], {
      cwd: wt,
      stdio: "ignore",
    });
    try {
      await once(child, "spawn");
      await run(child.pid as number);
    } finally {
      const gone = once(child, "exit");
      child.kill("SIGKILL");
      await gone;
    }
  }

  it("sees a live process working in the folder", async () => {
    await withChild(async (pid) => {
      const reason = await useOf(await readProcesses(), wt);

      expect(reason).toMatch(/in use by/);
      expect(reason).toContain(String(pid));
    });
  });

  it("leaves an excluded live process out", async () => {
    await withChild(async (pid) => {
      const seen = await readProcesses({ exclude: new Set([pid]) });

      expect((await useOf(seen, wt)) ?? "").not.toContain(`(pid ${pid})`);
    });
  });
});
