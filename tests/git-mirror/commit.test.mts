// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/commit.test.mts
//
//

// git mirror fetch <url> <commit>: a mirror holds each commit asked for by
// its full ID, fetched only if missing and never replaced by another, and
// keeps it under refs/git-mirror/commits/ through refreshes, prunes and the
// loss of upstream, for any Git to read over file://.

import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
    commit,
    config,
    git,
    mirror,
    mirrorAsync,
    mirrorDir,
    refs,
    report,
    root,
    sandbox,
    sshLog,
    start,
    until,
    upstream,
    upstreamDir,
} from "./harness.mts";

sandbox();

const url = "https://github.com/o/r";
const id = "github.com/o/r";
const prefix = "refs/git-mirror/commits/";

// The commit a revision names in a repository.
const commitOf = (rev: string, repo: string) =>
    git(["rev-parse", `${rev}^{commit}`], repo);

// The commits a mirror keeps.
const kept = (dir: string) =>
    refs(dir)
        .map((line) => line.split(" ")[0] ?? "")
        .filter((ref) => ref.startsWith(prefix))
        .map((ref) => ref.slice(prefix.length));

// A reader of the mirror that owes it nothing: a fresh repository that
// fetches one commit over file://, as vendir does once pointed at the
// mirror, and checks it out.
const reader = (name: string) => {
    const dir = join(root, "readers", name);
    git(["init", "--quiet", dir]);
    return dir;
};
const read = (name: string, oid: string) => {
    const dir = reader(name);
    git(
        ["fetch", "--quiet", "--depth", "1", `file://${mirrorDir(id)}`, oid],
        dir,
    );
    git(["-c", "advice.detachedHead=false", "checkout", "--quiet", oid], dir);
    return dir;
};

describe("git mirror fetch <commit>", () => {
    it("keeps a commit it holds, making no connection", () => {
        const work = upstream(id);
        mirror(["fetch", "--depth", "1", url, "v2"]);
        const b = commitOf("v2", work);
        const before = sshLog().length;
        const result = report(["fetch", "--depth", "1", url, b]);
        expect(result.code).toBe(0);
        expect(result.json.refs).toMatchObject([
            { ref: b, kind: "commit", status: "held", object: b },
        ]);
        expect(sshLog().length).toBe(before);
        expect(kept(mirrorDir(id))).toEqual([b]);
        const used = Number(config(mirrorDir(id), `mirror-ref.${b}.used`));
        expect(Math.abs(used - Date.now() / 1000)).toBeLessThan(60);
    });

    it("fetches a commit it lacks by its ID alone, at depth 1", () => {
        const work = upstream(id);
        mirror(["fetch", "--depth", "1", url, "v2"]);
        const a = commitOf("v1", work);
        const before = sshLog().length;
        expect(mirror(["fetch", "--depth", "1", url, a]).code).toBe(0);
        expect(sshLog().length).toBe(before + 1);
        const dir = mirrorDir(id);
        expect(refs(dir).map((line) => line.split(" ")[0])).toEqual([
            `${prefix}${a}`,
            "refs/tags/v2",
        ]);
        expect(git(["rev-list", "--count", a], dir)).toBe("1");
    });

    it("serves two locks' commits of one tag through refresh, prune and a lost upstream", () => {
        // The mirror was seeded at B by the tag v2; one worktree's lock
        // names A, an earlier commit, and another's B.
        const work = upstream(id);
        mirror(["fetch", "--depth", "1", url, "v2"]);
        const a = commitOf("v1", work);
        const b = commitOf("v2", work);
        expect(mirror(["fetch", "--depth", "1", url, a]).code).toBe(0);
        expect(mirror(["fetch", "--depth", "1", url, b]).code).toBe(0);

        // v2 moves on, as a floating tag does, and the refresh follows it;
        // a prune, and the loss of upstream, take neither commit.
        commit(work, "three");
        git(["tag", "--force", "v2"], work);
        git(["push", "--quiet", "--force", "origin", "v2"], work);
        const dir = mirrorDir(id);
        expect(mirror(["fetch", "--all"]).code).toBe(0);
        expect(commitOf("v2", dir)).toBe(commitOf("v2", work));
        git(["gc", "--quiet", "--prune=now"], dir);
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);

        // A warm request makes no connection at all.
        const before = sshLog().length;
        expect(mirror(["fetch", "--quiet", "--depth", "1", url, a, b])).toEqual(
            { code: 0, out: "", err: "" },
        );
        expect(sshLog().length).toBe(before);

        const readers = [
            [a, "one"],
            [b, "two"],
        ].map(([oid = "", file = ""]) => {
            const checkout = read(file, oid);
            expect(git(["rev-parse", "HEAD"], checkout)).toBe(oid);
            expect(readFileSync(join(checkout, file), "utf8")).toBe(
                `${file}\n`,
            );
            return checkout;
        });

        // Deleting the cache leaves each checkout whole.
        rmSync(join(root, "cache"), { recursive: true });
        for (const checkout of readers) {
            expect(git(["fsck", "--no-progress"], checkout)).toBe("");
            expect(git(["status", "--porcelain"], checkout)).toBe("");
        }
    });

    it("keeps a full mirror's history whole, and its commits through a pruning refresh", () => {
        const work = upstream(id);
        git(["switch", "--quiet", "-c", "topic"], work);
        commit(work, "topical");
        git(["push", "--quiet", "origin", "topic"], work);
        const x = git(["rev-parse", "HEAD"], work);
        mirror(["fetch", url]);
        const before = sshLog().length;
        expect(mirror(["fetch", url, x]).code).toBe(0);
        expect(sshLog().length).toBe(before);

        commit(work, "later");
        git(["push", "--quiet", "origin", "topic"], work);
        const y = git(["rev-parse", "HEAD"], work);
        expect(mirror(["fetch", url, y]).code).toBe(0);
        expect(sshLog().length).toBe(before + 1);

        git(["push", "--quiet", "origin", "--delete", "topic"], work);
        expect(mirror(["fetch", "--all"]).code).toBe(0);
        const dir = mirrorDir(id);
        git(["gc", "--quiet", "--prune=now"], dir);
        expect(refs(dir).map((line) => line.split(" ")[0])).toEqual(
            [
                `${prefix}${x}`,
                `${prefix}${y}`,
                "refs/heads/feature",
                "refs/heads/main",
                "refs/tags/v1",
                "refs/tags/v2",
            ].sort(),
        );
        expect(git(["rev-parse", "--is-shallow-repository"], dir)).toBe(
            "false",
        );
        expect(git(["rev-list", "--count", y], dir)).toBe("4");
    });

    it("reports a commit a server refuses by its ID, keeping none in its place", () => {
        // An old server sends no commit by an ID it does not advertise, as
        // annotated v1's commit is not.
        const work = upstream(id);
        const a = commitOf("v1", work);
        const result = report(["fetch", "--depth", "1", url, a], {
            GM_SSH_V0: "1",
        });
        expect(result.code).toBe(1);
        expect(result.json.refs).toMatchObject([{ ref: a, status: "missing" }]);
        expect(result.err).toContain("unadvertised object");
        expect(refs(mirrorDir(id))).toEqual([]);
    });

    it("fails for a commit upstream lacks, and keeps the rest", () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const lost = "1".repeat(40);
        const result = report(["fetch", "--depth", "1", url, a, lost]);
        expect(result.code).toBe(1);
        expect(result.json.ok).toBe(false);
        expect(
            result.json.refs.map((r: { status: string }) => r.status),
        ).toEqual(["fetched", "missing"]);
        expect(result.err).toContain(`${id}: ${lost}:`);
        expect(kept(mirrorDir(id))).toEqual([a]);
    });

    it("takes an abbreviated ID as a name, never as a commit", () => {
        const work = upstream(id);
        const short = commitOf("v1", work).slice(0, 12);
        const result = report(["fetch", url, short]);
        expect(result.code).toBe(1);
        expect(result.json.refs).toMatchObject([
            { request: short, ref: null, status: "missing" },
        ]);
    });

    it("refuses a commit given as a refspec", () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        for (const request of [`${a}:refs/heads/x`, `+${a}`])
            expect(mirror(["fetch", url, request]).code).toBe(2);
        expect(existsSync(join(root, "cache"))).toBe(false);
    });

    it("lets fetches and readers of one mirror run at once", async () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const b = commitOf("v2", work);
        mirror(["fetch", "--depth", "1", url, a]);
        const source = `file://${mirrorDir(id)}`;
        const readers = [1, 2, 3].map((n) => reader(`${n}`));
        const runs = [
            ...[a, b, a, b].map((oid) =>
                mirrorAsync(["fetch", "--depth", "1", url, oid]),
            ),
            ...readers.map((dir) =>
                start([
                    "git",
                    "-C",
                    dir,
                    "fetch",
                    "--quiet",
                    "--depth",
                    "1",
                    source,
                    a,
                ]),
            ),
        ];
        const codes = await Promise.all(runs.map((proc) => proc.exited));
        expect(codes).toEqual([0, 0, 0, 0, 0, 0, 0]);
        expect(kept(mirrorDir(id))).toEqual([a, b].sort());
        for (const dir of readers)
            expect(git(["cat-file", "-t", a], dir)).toBe("commit");
    });

    it("stops whole when terminated, leaving its lock free and nothing kept", async () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const started = Date.now();
        const proc = mirrorAsync(
            ["fetch", "--depth", "1", url, a],
            { GM_SSH_DELAY: "10" },
            true,
        );
        await until(() => sshLog().length === 1);
        proc.kill("SIGTERM");
        expect(await proc.exited).toBe(143);
        expect(Date.now() - started).toBeLessThan(8000);
        expect(kept(mirrorDir(id))).toEqual([]);

        const result = mirror(["fetch", "--depth", "1", url, a]);
        expect(result.code).toBe(0);
        expect(kept(mirrorDir(id))).toEqual([a]);
    });

    it("leaves a killed request's fetch holding the lock until it ends", async () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const proc = mirrorAsync(
            ["fetch", "--depth", "1", url, a],
            { GM_SSH_DELAY: "1" },
            true,
        );
        await until(() => sshLog().length === 1);
        proc.kill("SIGKILL");
        await proc.exited;

        // The fetch it started finishes under the lock, so the next request
        // waits for it, then finds the commit held.
        expect(mirror(["fetch", "--depth", "1", url, a]).code).toBe(0);
        expect(sshLog().length).toBe(1);
        expect(kept(mirrorDir(id))).toEqual([a]);
    });
});

describe("git mirror fetch <commit>, verified", () => {
    it("keeps no ref for an object by ID that is no commit", () => {
        const work = upstream(id);
        // v1 is annotated: its own ID is the tag object's.
        const tag = git(["rev-parse", "v1"], work);
        const result = report(["fetch", "--depth", "1", url, tag]);
        expect(result.code).toBe(1);
        expect(result.json.refs).toMatchObject([
            { ref: tag, status: "missing" },
        ]);
        expect(
            refs(mirrorDir(id)).filter((line) =>
                line.startsWith("refs/git-mirror/"),
            ),
        ).toEqual([]);
        expect(report(["info", url]).json.refs).toEqual([]);
    });

    it("makes a SHA-256 mirror for a SHA-256 commit", () => {
        const bare = upstreamDir(id);
        const work = join(root, "work256");
        git(["init", "--quiet", "--bare", "--object-format=sha256", bare]);
        git(["init", "--quiet", "--object-format=sha256", work]);
        git(["commit", "--quiet", "--allow-empty", "-m", "one"], work);
        git(["push", "--quiet", bare, "HEAD:refs/heads/main"], work);
        const head = git(["rev-parse", "HEAD"], work);
        expect(head).toHaveLength(64);
        const result = report(["fetch", "--depth", "1", url, head]);
        expect(result.code).toBe(0);
        expect(git(["rev-parse", "--show-object-format"], mirrorDir(id))).toBe(
            "sha256",
        );
    });

    it("makes a SHA-1 mirror whatever Git's default, and refuses a SHA-256 ID in it", () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const sha256 = {
            GIT_CONFIG_COUNT: "1",
            GIT_CONFIG_KEY_0: "init.defaultObjectFormat",
            GIT_CONFIG_VALUE_0: "sha256",
        };
        expect(report(["fetch", "--depth", "1", url, a], sha256).code).toBe(0);
        expect(git(["rev-parse", "--show-object-format"], mirrorDir(id))).toBe(
            "sha1",
        );
        const result = report(["fetch", url, "a".repeat(64)]);
        expect(result.code).toBe(1);
        expect(result.json.refs[0].reason).toBe(
            "a SHA-1 mirror holds no SHA-256 commit",
        );
    });

    it("keeps a mirror partial while a kept commit's history is gone upstream", () => {
        const work = upstream(id);
        git(["switch", "--quiet", "-c", "gone"], work);
        commit(work, "lost");
        git(["push", "--quiet", "origin", "gone"], work);
        const lost = git(["rev-parse", "HEAD"], work);
        mirror(["fetch", "--depth", "1", url, lost]);
        git(["push", "--quiet", "origin", "--delete", "gone"], work);
        git(["gc", "--quiet", "--prune=now"], upstreamDir(id));
        const result = mirror(["fetch", url]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("could not deepen it to full history");
        expect(config(mirrorDir(id), "mirror.profile")).toBe("partial");
        expect(kept(mirrorDir(id))).toEqual([lost]);
    });
});
