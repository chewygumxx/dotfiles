// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/vendor.test.mts
//
//

// vendor/ restored through the installed @chewygumxx/vendor-source, with
// chezmoi isolated from personal dotfiles. A counting loopback server
// stands in for GitHub, serving `git archive` tarballs of a fixture
// repository; each disposable worktree's lock names the committed lock's
// sources of both local kinds, chezmoi's `v{version}` and
// emmylua-analyzer-rust's `{version}`, and hk, which a package declares.
// Worktrees share only an archive cache; a dead proxy blocks every request
// that is not to the loopback server, and HOME holds a personal chezmoi
// configuration and source that must stay as they were.

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import {
    existsSync,
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    readlinkSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repository = join(import.meta.dir, "..");
const lockPath = ".config/vendor.lock.toml";
const installed = join(repository, "node_modules/@chewygumxx/vendor-source");
const cli = join(installed, "bin/cgxx-vendor.js");
const sources = ["chezmoi", "emmylua-analyzer-rust", "hk"];

type Entry = { path: string; ref: string; commit: string; url: string };

let root = "";
let requests: string[] = [];
let archives = new Map<string, Uint8Array>();
let server: ReturnType<typeof Bun.serve>;
// The server's port, which its URLs keep once it has stopped.
let port = 0;

const git = (args: string[], cwd: string) => {
    const result = Bun.spawnSync(["git", ...args], {
        cwd,
        env: {
            PATH: process.env.PATH ?? "/usr/bin:/bin",
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_CONFIG_NOSYSTEM: "1",
            GIT_AUTHOR_NAME: "t",
            GIT_AUTHOR_EMAIL: "t@example.com",
            GIT_COMMITTER_NAME: "t",
            GIT_COMMITTER_EMAIL: "t@example.com",
        },
    });
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    return result.stdout;
};

// Commit `files` to the fixture repository and serve the commit's archive
// for every source.
const commit = (files: Record<string, string>) => {
    const repo = join(root, "repo");
    for (const [name, text] of Object.entries(files)) {
        mkdirSync(join(repo, name, ".."), { recursive: true });
        writeFileSync(join(repo, name), text);
    }
    git(["add", "-A"], repo);
    git(["commit", "-qm", "c"], repo);
    const sha = git(["rev-parse", "HEAD"], repo).toString().trim();
    for (const path of sources)
        archives.set(
            `/${path}/archive/${sha}.tar.gz`,
            git(
                ["archive", "--format=tar.gz", `--prefix=${path}-${sha}/`, sha],
                repo,
            ),
        );
    return sha;
};

// The committed lock's entry for each source, at a fixture commit, served
// from loopback, as `cut` serves half of it and drops the connection.
const entries = (sha: string, cut = false): Entry[] => {
    const lock = Bun.TOML.parse(
        readFileSync(join(repository, lockPath), "utf8"),
    ) as Record<string, { ref: string }>;
    return sources.map((path) => ({
        path,
        ref: lock[path]?.ref ?? "",
        commit: sha,
        url: `http://127.0.0.1:${port}${cut ? "/cut" : ""}/${path}/archive/${sha}.tar.gz`,
    }));
};

const render = (list: Entry[]) =>
    list
        .map((entry) => {
            const bytes =
                archives.get(
                    entry.url.replace(/^http:\/\/[^/]+(\/cut)?/, ""),
                ) ?? new Uint8Array();
            return [
                `[${JSON.stringify(entry.path)}]`,
                `type = "archive"`,
                `url = ${JSON.stringify(entry.url)}`,
                `checksum.sha256 = "${createHash("sha256").update(bytes).digest("hex")}"`,
                `checksum.size = ${bytes.byteLength}`,
                `stripComponents = 1`,
                `git = "https://github.com/o/${entry.path}"`,
                `ref = ${JSON.stringify(entry.ref)}`,
                `commit = ${JSON.stringify(entry.commit)}`,
            ].join("\n");
        })
        .join("\n\n");

// A disposable worktree whose lock holds `list`, and which finds the
// installed packages as a worktree of this repository does.
const worktree = (name: string, list: Entry[]) => {
    const dir = join(root, name);
    mkdirSync(join(dir, ".config"), { recursive: true });
    if (!existsSync(join(dir, "node_modules")))
        symlinkSync(
            join(repository, "node_modules"),
            join(dir, "node_modules"),
        );
    writeFileSync(join(dir, lockPath), render(list));
    return dir;
};

// Each path under `dir`, with its kind, mode and digest or target.
const inventory = (dir: string) => {
    const found: Record<string, string> = {};
    const walk = (path: string, rel: string) => {
        for (const name of readdirSync(path).sort()) {
            const child = join(path, name);
            const key = rel ? `${rel}/${name}` : name;
            const stat = lstatSync(child);
            if (stat.isSymbolicLink()) found[key] = `-> ${readlinkSync(child)}`;
            else if (stat.isDirectory()) walk(child, key);
            else
                found[key] = `${stat.mode & 0o111 ? "x" : "-"} ${createHash(
                    "sha256",
                )
                    .update(readFileSync(child))
                    .digest("hex")}`;
        }
    };
    walk(dir, "");
    return found;
};

// The tree `git archive` gives of a commit, the independent baseline.
const baseline = (sha: string) => {
    const dir = mkdtempSync(join(root, "baseline-"));
    const tar = Bun.spawnSync(["tar", "-x", "-C", dir], {
        stdin: git(["archive", sha], join(root, "repo")),
    });
    if (tar.exitCode !== 0) throw new Error(tar.stderr.toString());
    return inventory(dir);
};

// The environment of a restore: nothing of the caller's but PATH, a HOME
// holding personal chezmoi files, a synthetic global mise configuration
// that pins other versions, and a proxy that refuses every connection
// but to loopback, which Go never proxies.
const environment = (extra: Record<string, string> = {}) => ({
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: join(root, "home"),
    CGXX_VENDOR_CACHE: join(root, "cache"),
    MISE_GLOBAL_CONFIG_FILE: join(root, "home/global-mise.toml"),
    HTTPS_PROXY: "http://127.0.0.1:9",
    HTTP_PROXY: "http://127.0.0.1:9",
    ...extra,
});

const run = async (
    command: string[],
    cwd: string,
    extra: Record<string, string> = {},
    env = environment(extra),
) => {
    const child = Bun.spawn(command, {
        cwd,
        env,
        stdout: "pipe",
        stderr: "pipe",
    });
    const [status, stderr] = await Promise.all([
        child.exited,
        new Response(child.stderr).text(),
    ]);
    return { status, stderr };
};

const restore = (dir: string) => run(["bun", cli, "restore"], dir);

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "vendor-test."));
    requests = [];
    archives = new Map();
    server = Bun.serve({
        port: 0,
        hostname: "127.0.0.1",
        fetch(request) {
            const path = new URL(request.url).pathname;
            requests.push(path);
            const cut = path.startsWith("/cut/");
            const bytes = archives.get(cut ? path.slice(4) : path);
            if (!bytes) return new Response("missing", { status: 404 });
            if (!cut) return new Response(bytes);
            // Half the archive, of the length the whole declares, then the end.
            return new Response(
                new ReadableStream({
                    start(controller) {
                        controller.enqueue(
                            bytes.slice(0, bytes.byteLength >> 1),
                        );
                        controller.close();
                    },
                }),
                { headers: { "content-length": String(bytes.byteLength) } },
            );
        },
    });
    port = server.port ?? 0;
    mkdirSync(join(root, "repo"));
    git(["init", "-q"], join(root, "repo"));
    const home = join(root, "home");
    mkdirSync(join(home, ".config/chezmoi"), { recursive: true });
    mkdirSync(join(home, ".local/share/chezmoi"), { recursive: true });
    writeFileSync(
        join(home, ".config/chezmoi/chezmoi.toml"),
        "[data]\nmine = 1\n",
    );
    writeFileSync(join(home, ".local/share/chezmoi/dot_mine"), "mine\n");
    writeFileSync(
        join(home, "global-mise.toml"),
        '[tools]\nchezmoi = "2.0.0"\nhk = "2.0.0"\n',
    );
});

afterEach(() => {
    server.stop(true);
    rmSync(root, { recursive: true, force: true });
});

describe("the installed vendor-source", () => {
    it("checks the committed lock, whatever the global mise configuration", async () => {
        // mise's own state, its trust of this checkout included, stays.
        const { status, stderr } = await run(
            ["bun", cli, "check"],
            repository,
            {},
            {
                ...process.env,
                MISE_GLOBAL_CONFIG_FILE: join(root, "home/global-mise.toml"),
            },
        );
        expect(stderr).toBe("");
        expect(status).toBe(0);
    });

    it("restores two worktrees from one download, then offline", async () => {
        const sha = commit({ a: "a\n", "bin/run": "#!/bin/sh\n", empty: "" });
        Bun.spawnSync(["chmod", "+x", join(root, "repo/bin/run")]);
        symlinkSync("a", join(root, "repo/link"));
        const tip = commit({});
        const personal = () =>
            [".config/chezmoi", ".local/share/chezmoi"].map((path) =>
                inventory(join(root, "home", path)),
            );
        const before = personal();
        const one = worktree("w1", entries(tip));
        expect((await restore(one)).status).toBe(0);
        expect(requests.length).toBe(sources.length);
        server.stop(true);
        const two = worktree("w2", entries(tip));
        const lock = readFileSync(join(two, lockPath), "utf8");
        expect((await restore(two)).status).toBe(0);
        expect(requests.length).toBe(sources.length);
        for (const dir of [one, two])
            for (const path of sources)
                expect(inventory(join(dir, "vendor", path))).toEqual(
                    baseline(tip),
                );
        expect(readFileSync(join(two, lockPath), "utf8")).toBe(lock);
        // chezmoi's personal configuration, state and source, as they were.
        expect(personal()).toEqual(before);
        for (const path of [".cache/chezmoi", ".local/state/chezmoi"])
            expect(existsSync(join(root, "home", path))).toBe(false);
        expect(sha).not.toBe(tip);
    });

    it("restores in setup, which CGXX_VENDOR_SYNC=0 skips", async () => {
        const tasks = Bun.TOML.parse(
            readFileSync(join(installed, "tasks.toml"), "utf8"),
        ) as { task_templates: Record<string, { run: string }> };
        const setup = tasks.task_templates["cgxx:setup:vendor"]?.run ?? "";
        const sha = commit({ a: "a\n" });
        const dir = worktree("w1", entries(sha));
        expect(
            (await run(["sh", "-c", setup], dir, { CGXX_VENDOR_SYNC: "0" }))
                .status,
        ).toBe(0);
        expect(existsSync(join(dir, "vendor"))).toBe(false);
        expect((await run(["sh", "-c", setup], dir)).status).toBe(0);
        expect(inventory(join(dir, "vendor/hk"))).toEqual(baseline(sha));
    });

    it("keeps the last good tree, and the other worktree, on a failure", async () => {
        const good = commit({ f: "one\n" });
        const bad = commit({ f: "two\n" });
        const one = worktree("w1", entries(good));
        const two = worktree("w2", entries(good));
        for (const dir of [one, two])
            expect((await restore(dir)).status).toBe(0);
        const other = inventory(join(two, "vendor"));
        // An interrupted download.
        worktree("w1", entries(bad, true));
        expect((await restore(one)).status).toBe(1);
        expect(inventory(join(one, "vendor/hk"))).toEqual(baseline(good));
        // A corrupt cached response, with the host unreachable.
        worktree("w1", entries(bad));
        expect((await restore(one)).status).toBe(0);
        const external = join(root, "cache/external");
        for (const name of readdirSync(external))
            writeFileSync(join(external, name), "corrupt");
        server.stop(true);
        worktree("w1", entries(good));
        expect((await restore(one)).status).toBe(1);
        expect(inventory(join(one, "vendor/hk"))).toEqual(baseline(bad));
        expect(readdirSync(join(one, "vendor")).sort()).toEqual([
            ".cgxx-vendor.json",
            ...sources,
        ]);
        expect(inventory(join(two, "vendor"))).toEqual(other);
    });
});
