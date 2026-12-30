// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/harness.mts
//
//

// What the git-mirror tests share: a fresh temporary root per test, holding
// the cache, a home, and fixture upstreams as bare repositories under
// upstream/<host>/<path>.git. No test reaches a host. Every SSH connection
// Git makes goes to a stand-in `ssh`, which logs it and serves the fixture
// with the path the address names, so the script under test, and the clones
// it makes, run unmodified against real addresses such as
// git@github.com:o/r.git. The user's own Git configuration is shut out.
//
// git-mirror is installed into the home as chezmoi installs it, as
// ~/.local/bin/git-mirror, and run as Git runs it, `git mirror`, so its
// own interpreter line chooses what runs it. GIT_MIRROR names another
// implementation to install, relative to the repository's root.
//
// A test file calls `sandbox()` once, at its top: Bun loads this module
// once for every file, so hooks registered on load would reach only the
// first.

import { afterEach, beforeEach } from "bun:test";
import {
    chmodSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// The implementation under test.
const implementation = resolve(
    import.meta.dir,
    "..",
    "..",
    process.env.GIT_MIRROR ?? "home/dot_local/bin/executable_git-mirror",
);

export let root = "";

// Where the implementation is installed in the sandbox's home.
const installed = () => join(root, "home", ".local", "bin", "git-mirror");

// The stand-in for ssh. It skips ssh's options, takes the host and the
// remote command Git asks for, such as `git-upload-pack 'o/r.git'`, logs
// them, and runs that command locally on upstream/<host>/<path>. `-G`, with
// which Git may probe for OpenSSH, succeeds. Two cues change the server it
// plays: GM_SSH_DELAY, seconds to wait once the connection is logged, and
// GM_SSH_V0, which keeps protocol v2 from it, so that, as an old server
// would, it refuses to send a commit by an ID it does not advertise.
const fakeSsh = `#!/usr/bin/env bash
while [[ \${1-} == -* ]]; do
    case $1 in
    -o | -p | -i | -l | -F) shift 2 ;;
    *) shift ;;
    esac
done
(($# >= 2)) || exit 0
host=\${1#*@}
shift
cmd=$*
printf '%s %s\\n' "$host" "$cmd" >>"$GM_SSH_LOG"
[[ -z \${GM_SSH_DELAY-} ]] || sleep "$GM_SSH_DELAY"
[[ -z \${GM_SSH_V0-} ]] || unset GIT_PROTOCOL
prog=\${cmd%% *}
path=\${cmd#* }
path=\${path#\\'}
path=\${path%\\'}
path=\${path#/}
exec "$prog" "$GM_UPSTREAM/$host/$path"
`;

export const sandbox = () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "git-mirror-test."));
        mkdirSync(join(root, "bin"));
        mkdirSync(join(root, "home", ".local", "bin"), { recursive: true });
        writeFileSync(join(root, "bin", "ssh"), fakeSsh, { mode: 0o755 });
        copyFileSync(implementation, installed());
        chmodSync(installed(), 0o755);
    });
    afterEach(() => {
        // A test may leave the cache unwritable.
        Bun.spawnSync(["chmod", "-R", "u+w", root]);
        rmSync(root, { recursive: true, force: true });
    });
};

// The environment every command runs in: isolated from the user's Git
// configuration, with SSH sent to the stand-in and the home's
// ~/.local/bin first on PATH.
const env = (extra: Record<string, string> = {}) => ({
    PATH: `${join(root, "home", ".local", "bin")}:${process.env.PATH ?? "/usr/bin:/bin"}`,
    HOME: join(root, "home"),
    XDG_CACHE_HOME: join(root, "cache"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_SSH_COMMAND: join(root, "bin", "ssh"),
    GIT_SSH_VARIANT: "ssh",
    GM_SSH_LOG: join(root, "ssh.log"),
    GM_UPSTREAM: join(root, "upstream"),
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.invalid",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.invalid",
    ...extra,
});

export type Result = { code: number; out: string; err: string };

// Run a command in the test's root.
export const run = (
    argv: string[],
    extra: Record<string, string> = {},
    cwd = root,
): Result => {
    const result = Bun.spawnSync(argv, { cwd, env: env(extra) });
    return {
        code: result.exitCode,
        out: result.stdout.toString().trim(),
        err: result.stderr.toString().trim(),
    };
};

// Run git-mirror, as `git mirror`.
export const mirror = (args: string[], extra: Record<string, string> = {}) =>
    run(["git", "mirror", ...args], extra);

// Start a command in the test's root without waiting for it.
export const start = (argv: string[], extra: Record<string, string> = {}) =>
    Bun.spawn(argv, {
        cwd: root,
        env: env(extra),
        stdout: "pipe",
        stderr: "pipe",
    });

// Start git-mirror without waiting for it, for the tests of concurrency;
// with `direct`, as itself rather than under `git`, so that a signal sent
// to the process reaches git-mirror.
export const mirrorAsync = (
    args: string[],
    extra: Record<string, string> = {},
    direct = false,
) => start(direct ? [installed(), ...args] : ["git", "mirror", ...args], extra);

// Wait until a condition holds, failing the test after `limit` ms.
export const until = async (condition: () => boolean, limit = 10_000) => {
    const deadline = Date.now() + limit;
    while (!condition()) {
        if (Date.now() > deadline) throw new Error("timed out waiting");
        await Bun.sleep(20);
    }
};

// Run git, and fail the test on an error.
export const git = (args: string[], cwd = root) => {
    const result = run(["git", ...args], {}, cwd);
    if (result.code !== 0)
        throw new Error(`git ${args.join(" ")}: ${result.err}`);
    return result.out;
};

// The SSH connections made so far, as `<host> <command>` lines.
export const sshLog = () => {
    const path = join(root, "ssh.log");
    return existsSync(path)
        ? readFileSync(path, "utf8").trim().split("\n").filter(Boolean)
        : [];
};

// The cache's mirror of an identity such as github.com/o/r.
export const mirrorDir = (id: string) =>
    join(root, "cache", "git", "mirror", `${id}.git`);

// The fixture upstream of an identity.
export const upstreamDir = (id: string) => join(root, "upstream", `${id}.git`);

// A fixture upstream at upstream/<id>.git: `main` with two commits, a
// `feature` branch, an annotated tag v1 on the first commit and a
// lightweight tag v2 on the second, and a GitHub-style refs/pull/1/head,
// which no mirror should ever fetch. As GitHub does, it filters what it
// sends when asked to. Returns the work tree, from which a test can push
// more.
export const upstream = (id: string) => {
    const bare = upstreamDir(id);
    const work = join(root, "work", id);
    mkdirSync(work, { recursive: true });
    git(["init", "--quiet", "--bare", "--initial-branch=main", bare]);
    git(["config", "uploadpack.allowFilter", "true"], bare);
    git(["init", "--quiet", "--initial-branch=main", work]);
    commit(work, "one");
    git(["tag", "-a", "-m", "v1", "v1"], work);
    commit(work, "two");
    git(["tag", "v2"], work);
    git(["branch", "feature"], work);
    git(["remote", "add", "origin", bare], work);
    git(["push", "--quiet", "origin", "main", "feature", "v1", "v2"], work);
    git(["push", "--quiet", "origin", "main:refs/pull/1/head"], work);
    return work;
};

// Commit a new file to a work tree.
export const commit = (work: string, name: string) => {
    writeFileSync(join(work, name), `${name}\n`);
    git(["add", name], work);
    git(["commit", "--quiet", "-m", name], work);
};

// The refs of a repository, as `<refname> <oid>` sorted.
export const refs = (repo: string) =>
    git(["for-each-ref", "--format=%(refname) %(objectname)"], repo)
        .split("\n")
        .filter(Boolean)
        .sort();

// A config value of a repository, or undefined.
export const config = (repo: string, key: string) => {
    const result = run(["git", "-C", repo, "config", "--get", key]);
    return result.code === 0 ? result.out : undefined;
};

// Every file's inode under a directory.
export const inodes = (dir: string): Set<number> => {
    const found = new Set<number>();
    const walk = (path: string) => {
        for (const entry of readdirSync(path, { withFileTypes: true })) {
            const child = join(path, entry.name);
            if (entry.isDirectory()) walk(child);
            else if (entry.isFile()) found.add(statSync(child).ino);
        }
    };
    walk(dir);
    return found;
};
