// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/fetch.test.mts
//
//

// git mirror fetch: a `pinned` mirror holds only the tags asked for, at
// depth 1, and fetches none it already holds; a `full` one holds every
// branch and tag, pruned, and never a pull request's ref.

import { describe, expect, it } from "bun:test";
import {
    existsSync,
    readdirSync,
    readFileSync,
    renameSync,
    statSync,
} from "node:fs";
import { join } from "node:path";
import {
    bash,
    commit,
    config,
    git,
    mirror,
    mirrorAsync,
    mirrorDir,
    refs,
    root,
    run,
    sandbox,
    sshLog,
    upstream,
    upstreamDir,
} from "./harness.mts";

sandbox();

const url = "https://github.com/o/r";
const id = "github.com/o/r";

describe("git mirror fetch --pinned", () => {
    it("creates a bare mirror with no refspec, push disabled", () => {
        upstream(id);
        const result = mirror(["fetch", "--pinned", url, "v1"]);
        expect(result).toEqual({ code: 0, out: mirrorDir(id), err: "" });
        const dir = mirrorDir(id);
        expect(git(["rev-parse", "--is-bare-repository"], dir)).toBe("true");
        expect(config(dir, "remote.origin.fetch")).toBeUndefined();
        expect(config(dir, "remote.origin.url")).toBe("git@github.com:o/r.git");
        expect(config(dir, "remote.origin.pushurl")).toBe(
            "no-push://git-mirror",
        );
        expect(config(dir, "mirror.profile")).toBe("pinned");
        expect(run(["git", "-C", dir, "push", "origin", "v1"]).code).not.toBe(
            0,
        );
    });

    it("holds only the tags asked for, each at depth 1", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v2", "refs/tags/v1"]);
        const dir = mirrorDir(id);
        const held = refs(dir).map((line) => line.split(" ")[0]);
        expect(held).toEqual(["refs/tags/v1", "refs/tags/v2"]);
        expect(git(["rev-parse", "--is-shallow-repository"], dir)).toBe("true");
        expect(git(["rev-list", "--count", "v2"], dir)).toBe("1");
        // The annotated tag keeps its tag object.
        expect(git(["cat-file", "-t", "refs/tags/v1"], dir)).toBe("tag");
    });

    it("makes no connection for a tag it already holds", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v1"]);
        const before = sshLog().length;
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const result = mirror(["fetch", "--pinned", url, "v1"]);
        expect(result.code).toBe(0);
        expect(sshLog().length).toBe(before);
    });

    it("adds a tag to those it holds", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v1"]);
        mirror(["fetch", "--pinned", url, "v2"]);
        expect(refs(mirrorDir(id)).length).toBe(2);
    });

    it("fails, reporting it, for a tag upstream lacks", () => {
        upstream(id);
        const result = mirror(["fetch", "--pinned", url, "v9"]);
        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain("could not fetch");
    });

    it("refuses a name that is no tag", () => {
        upstream(id);
        expect(mirror(["fetch", "--pinned", url, "a..b"]).code).toBe(1);
    });

    it("records the use of the mirror and of each tag", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v1"]);
        const dir = mirrorDir(id);
        const now = Date.now() / 1000;
        for (const key of ["mirror.used", "mirror.v1.used"])
            expect(Math.abs(Number(config(dir, key)) - now)).toBeLessThan(60);
    });

    it("lets two fetches at once both succeed", async () => {
        upstream(id);
        const runs = [1, 2].map(() =>
            mirrorAsync(["fetch", "--pinned", url, "v1", "v2"]),
        );
        const codes = await Promise.all(runs.map((proc) => proc.exited));
        expect(codes).toEqual([0, 0]);
        expect(refs(mirrorDir(id)).length).toBe(2);
    });
});

describe("git mirror fetch, past its time limit", () => {
    // The Bash reference's limit, timeout(1)'s, cannot be shortened.
    it.skipIf(bash)(
        "stops the whole process group, a part deaf to SIGTERM too",
        () => {
            upstream(id);
            const pids = join(root, "pids");
            const started = Date.now();
            const result = mirror(["fetch", "--pinned", url, "v1"], {
                GIT_MIRROR_TIMEOUT: "1",
                GM_SSH_HANG: pids,
            });
            expect(result.code).toBe(1);
            expect(result.err).toContain("gave up after 1 seconds");
            expect(Date.now() - started).toBeLessThan(15_000);
            for (const pid of readFileSync(pids, "utf8").trim().split("\n"))
                expect(run(["kill", "-0", pid]).code).not.toBe(0);
            // Nothing is left holding the mirror's lock.
            expect(mirror(["fetch", "--pinned", url, "v1"]).code).toBe(0);
        },
        // One second's limit, then five seconds' grace before SIGKILL.
        20_000,
    );
});

describe("git mirror fetch", () => {
    it("holds every branch and tag, and no pull request's ref", () => {
        const work = upstream(id);
        expect(mirror(["fetch", url]).code).toBe(0);
        const dir = mirrorDir(id);
        expect(config(dir, "mirror.profile")).toBe("full");
        const held = refs(dir).map((line) => line.split(" ")[0]);
        expect(held).toEqual([
            "refs/heads/feature",
            "refs/heads/main",
            "refs/tags/v1",
            "refs/tags/v2",
        ]);
        expect(git(["rev-parse", "--is-shallow-repository"], dir)).toBe(
            "false",
        );
        expect(git(["rev-parse", "main"], dir)).toBe(
            git(["rev-parse", "main"], work),
        );
    });

    it("prunes what upstream no longer has, and fetches what is new", () => {
        const work = upstream(id);
        mirror(["fetch", url]);
        git(["push", "--quiet", "origin", "--delete", "feature", "v2"], work);
        commit(work, "three");
        git(["push", "--quiet", "origin", "main"], work);
        mirror(["fetch", url]);
        const dir = mirrorDir(id);
        const held = refs(dir).map((line) => line.split(" ")[0]);
        expect(held).toEqual(["refs/heads/main", "refs/tags/v1"]);
        expect(git(["rev-parse", "main"], dir)).toBe(
            git(["rev-parse", "main"], work),
        );
    });

    it("makes no connection when every tag named is held", () => {
        upstream(id);
        mirror(["fetch", url]);
        const before = sshLog().length;
        expect(mirror(["fetch", url, "v1", "v2"]).code).toBe(0);
        expect(sshLog().length).toBe(before);
    });

    it("keeps a mirror's profile whatever it is asked for later", () => {
        upstream(id);
        mirror(["fetch", url]);
        expect(mirror(["fetch", "--pinned", url, "v1"]).code).toBe(0);
        expect(config(mirrorDir(id), "mirror.profile")).toBe("full");
    });

    it("tags the cache's root as a cache, private to the user", () => {
        upstream(id);
        mirror(["fetch", url]);
        const cache = join(root, "cache", "git", "mirror");
        expect(readFileSync(join(cache, "CACHEDIR.TAG"), "utf8")).toStartWith(
            "Signature: 8a477f597d28d172789f06886806bc55\n",
        );
        expect(statSync(cache).mode & 0o777).toBe(0o700);
    });

    it("fails, leaving no half-made mirror, when upstream is missing", () => {
        const result = mirror(["fetch", url]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("could not refresh");
        // The mirror itself was made before the fetch, and is kept for the
        // next one; nothing of its making is left beside it.
        const owner = join(root, "cache", "git", "mirror", "github.com", "o");
        expect(readdirSync(owner)).toEqual(["r.git"]);
    });

    it("gives no mirror for an address on another host", () => {
        const result = mirror(["fetch", "https://example.org/o/r"]);
        expect(result.code).toBe(1);
        expect(existsSync(join(root, "cache"))).toBe(false);
    });
});
