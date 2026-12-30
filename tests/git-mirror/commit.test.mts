// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/commit.test.mts
//
//

// git mirror fetch --commit: a mirror holds each commit asked for by its
// ID, fetched only if missing and never replaced by another, and keeps it
// under refs/git-mirror/commits/ through refreshes, prunes and the loss of
// upstream, for any Git to read over file://.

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

describe("git mirror fetch --commit", () => {
    it("keeps a commit it holds, making no connection", () => {
        const work = upstream(id);
        mirror(["fetch", "--pinned", url, "v2"]);
        const b = commitOf("v2", work);
        const before = sshLog().length;
        expect(mirror(["fetch", "--pinned", "--commit", url, b])).toEqual({
            code: 0,
            out: mirrorDir(id),
            err: "",
        });
        expect(sshLog().length).toBe(before);
        expect(kept(mirrorDir(id))).toEqual([b]);
        const used = Number(config(mirrorDir(id), `mirror-commit.${b}.used`));
        expect(Math.abs(used - Date.now() / 1000)).toBeLessThan(60);
    });

    it("fetches a commit it lacks by its ID alone, at depth 1", () => {
        const work = upstream(id);
        mirror(["fetch", "--pinned", url, "v2"]);
        const a = commitOf("v1", work);
        const before = sshLog().length;
        expect(mirror(["fetch", "--pinned", "--commit", url, a]).code).toBe(0);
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
        mirror(["fetch", "--pinned", url, "v2"]);
        const a = commitOf("v1", work);
        const b = commitOf("v2", work);
        expect(mirror(["fetch", "--pinned", "--commit", url, a]).code).toBe(0);
        expect(mirror(["fetch", "--pinned", "--commit", url, b]).code).toBe(0);

        // v2 moves on, as a floating tag does, and the refresh follows it;
        // a prune, and the loss of upstream, take neither commit.
        commit(work, "three");
        git(["tag", "--force", "v2"], work);
        git(["push", "--quiet", "--force", "origin", "v2"], work);
        const dir = mirrorDir(id);
        expect(mirror(["refresh"]).code).toBe(0);
        expect(commitOf("v2", dir)).toBe(commitOf("v2", work));
        git(["gc", "--quiet", "--prune=now"], dir);
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);

        // A warm request makes no connection at all.
        const before = sshLog().length;
        expect(mirror(["fetch", "--pinned", "--commit", url, a, b])).toEqual({
            code: 0,
            out: dir,
            err: "",
        });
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
        expect(mirror(["fetch", "--commit", url, x]).code).toBe(0);
        expect(sshLog().length).toBe(before);

        commit(work, "later");
        git(["push", "--quiet", "origin", "topic"], work);
        const y = git(["rev-parse", "HEAD"], work);
        expect(mirror(["fetch", "--commit", url, y]).code).toBe(0);
        expect(sshLog().length).toBe(before + 1);

        git(["push", "--quiet", "origin", "--delete", "topic"], work);
        expect(mirror(["refresh"]).code).toBe(0);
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

    it("takes a hint when a server refuses the ID, only if it brings that commit", () => {
        // An old server sends no commit by an ID it does not advertise, as
        // annotated v1's commit is not.
        const work = upstream(id);
        const a = commitOf("v1", work);
        const old = { GM_SSH_V0: "1" };
        const dir = mirrorDir(id);

        // v2 brings a later commit, which is never kept as A.
        let result = mirror(
            ["fetch", "--pinned", "--commit", url, `${a}@refs/tags/v2`],
            old,
        );
        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain("unadvertised object");
        expect(result.err).toContain(`${id}: could not fetch commit ${a}`);
        expect(refs(dir)).toEqual([]);

        result = mirror(
            ["fetch", "--pinned", "--commit", url, `${a}@refs/tags/v1`],
            old,
        );
        expect(result).toEqual({ code: 0, out: dir, err: "" });
        expect(kept(dir)).toEqual([a]);
    });

    it("fails, printing no path, for a commit upstream lacks", () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const lost = "1".repeat(40);
        const result = mirror(["fetch", "--pinned", "--commit", url, a, lost]);
        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain(`could not fetch commit ${lost}`);
        expect(result.err).not.toContain(`could not fetch commit ${a}`);
    });

    it("refuses what is not a full commit ID, or a hint that is no tag or branch", () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        for (const request of [
            a.slice(0, 12),
            "v1",
            "refs/tags/v1",
            `${a}@v1`,
            `${a}@refs/pull/1/head`,
            `${a}@`,
        ])
            expect(mirror(["fetch", "--commit", url, request]).code).toBe(1);
        expect(mirror(["fetch", "--commit", url]).code).toBe(2);
        expect(existsSync(join(root, "cache"))).toBe(false);
    });

    it("lets fetches and readers of one mirror run at once", async () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const b = commitOf("v2", work);
        mirror(["fetch", "--pinned", "--commit", url, a]);
        const source = `file://${mirrorDir(id)}`;
        const readers = [1, 2, 3].map((n) => reader(`${n}`));
        const runs = [
            ...[a, b, a, b].map((oid) =>
                mirrorAsync(["fetch", "--pinned", "--commit", url, oid]),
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
            ["fetch", "--pinned", "--commit", url, a],
            { GM_SSH_DELAY: "10" },
            true,
        );
        await until(() => sshLog().length === 1);
        proc.kill("SIGTERM");
        expect(await proc.exited).toBe(143);
        expect(Date.now() - started).toBeLessThan(8000);
        expect(kept(mirrorDir(id))).toEqual([]);

        const result = mirror(["fetch", "--pinned", "--commit", url, a]);
        expect(result.code).toBe(0);
        expect(kept(mirrorDir(id))).toEqual([a]);
    });

    it("leaves a killed request's fetch holding the lock until it ends", async () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        const proc = mirrorAsync(
            ["fetch", "--pinned", "--commit", url, a],
            { GM_SSH_DELAY: "1" },
            true,
        );
        await until(() => sshLog().length === 1);
        proc.kill("SIGKILL");
        await proc.exited;

        // The fetch it started finishes under the lock, so the next request
        // waits for it, then finds the commit held.
        expect(mirror(["fetch", "--pinned", "--commit", url, a]).code).toBe(0);
        expect(sshLog().length).toBe(1);
        expect(kept(mirrorDir(id))).toEqual([a]);
    });
});
