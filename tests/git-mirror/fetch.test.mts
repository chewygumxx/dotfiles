// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/fetch.test.mts
//
//

// git mirror fetch: a partial mirror holds only the refs asked for, at its
// depth, and fetches none it already holds; a full one holds every branch
// and tag, pruned, and never a pull request's ref; a mirror only ever
// becomes full. Each report comes in every format.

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
    commit,
    config,
    git,
    mirror,
    mirrorAsync,
    mirrorDir,
    refs,
    report,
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

const names = (repo: string) => refs(repo).map((line) => line.split(" ")[0]);

describe("git mirror fetch <refspec>...", () => {
    it("creates a bare partial mirror with no refspec, push disabled", () => {
        upstream(id);
        const result = report(["fetch", "--depth", "1", url, "v1"]);
        expect(result.code).toBe(0);
        expect(result.err).toBe("");
        expect(result.json).toMatchObject({
            version: 1,
            ok: true,
            identity: id,
            path: mirrorDir(id),
            profile: "partial",
            depth: 1,
            refs: [
                {
                    request: "v1",
                    ref: "refs/tags/v1",
                    kind: "tag",
                    status: "fetched",
                },
            ],
        });
        const dir = mirrorDir(id);
        expect(git(["rev-parse", "--is-bare-repository"], dir)).toBe("true");
        expect(config(dir, "remote.origin.fetch")).toBeUndefined();
        expect(config(dir, "remote.origin.url")).toBe("git@github.com:o/r.git");
        expect(config(dir, "remote.origin.pushurl")).toBe(
            "no-push://git-mirror",
        );
        expect(run(["git", "-C", dir, "push", "origin", "v1"]).code).not.toBe(
            0,
        );
    });

    it("holds only the refs asked for, each at its depth", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "refs/tags/v2", "v1", "feature"]);
        const dir = mirrorDir(id);
        expect(names(dir)).toEqual([
            "refs/heads/feature",
            "refs/tags/v1",
            "refs/tags/v2",
        ]);
        expect(git(["rev-parse", "--is-shallow-repository"], dir)).toBe("true");
        expect(git(["rev-list", "--count", "v2"], dir)).toBe("1");
        // The annotated tag keeps its tag object.
        expect(git(["cat-file", "-t", "refs/tags/v1"], dir)).toBe("tag");
    });

    it("resolves a bare name as Git does, a tag before a branch", () => {
        const work = upstream(id);
        git(["branch", "v2"], work);
        git(["push", "--quiet", "origin", "refs/heads/v2"], work);
        const result = report(["fetch", url, "v2", "main"]);
        expect(result.json.refs.map((r: { ref: string }) => r.ref)).toEqual([
            "refs/tags/v2",
            "refs/heads/main",
        ]);
    });

    it("makes no connection for refs it already holds", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1", "feature"]);
        const before = sshLog().length;
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const result = report(["fetch", url, "v1", "refs/heads/feature"]);
        expect(result.code).toBe(0);
        expect(
            result.json.refs.map((r: { status: string }) => r.status),
        ).toEqual(["held", "held"]);
        expect(sshLog().length).toBe(before);
    });

    it("adds a ref to those it holds", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        mirror(["fetch", url, "v2"]);
        expect(names(mirrorDir(id))).toEqual(["refs/tags/v1", "refs/tags/v2"]);
    });

    it("fails, reporting it, for a ref upstream lacks, and keeps the rest", () => {
        upstream(id);
        const result = report(["fetch", "--depth", "1", url, "v1", "v9"]);
        expect(result.code).toBe(1);
        expect(result.json.ok).toBe(false);
        expect(result.json.refs).toMatchObject([
            { request: "v1", status: "fetched" },
            { request: "v9", ref: null, status: "missing" },
        ]);
        expect(result.err).toContain("github.com/o/r: v9:");
        expect(names(mirrorDir(id))).toEqual(["refs/tags/v1"]);
    });

    it.each(["a..b", "refs/pull/1/head", "+v1", "v1:refs/tags/v1", "^v1"])(
        "refuses %s, which names no tag, branch or commit",
        (refspec) => {
            upstream(id);
            const result = mirror(["fetch", url, refspec]);
            expect(result.code).toBe(2);
            expect(existsSync(join(root, "cache"))).toBe(false);
        },
    );

    it("refuses --depth with no refspec, as a full mirror has full history", () => {
        expect(mirror(["fetch", "--depth", "1", url]).code).toBe(2);
    });

    it("records the use of the mirror and of each ref", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        const dir = mirrorDir(id);
        const now = Date.now() / 1000;
        for (const key of [
            "mirror.created",
            "mirror.fetched",
            "mirror-ref.refs/tags/v1.used",
        ])
            expect(Math.abs(Number(config(dir, key)) - now)).toBeLessThan(60);
    });

    it("lets two fetches at once both succeed", async () => {
        upstream(id);
        const runs = [1, 2].map(() =>
            mirrorAsync(["fetch", "--depth", "1", url, "v1", "v2"]),
        );
        const codes = await Promise.all(runs.map((proc) => proc.exited));
        expect(codes).toEqual([0, 0]);
        expect(names(mirrorDir(id))).toEqual(["refs/tags/v1", "refs/tags/v2"]);
    });

    it("serves a shallower request, and refuses a deeper one", () => {
        upstream(id);
        mirror(["fetch", "--depth", "2", url, "v2"]);
        expect(mirror(["fetch", "--depth", "1", url, "v1"]).code).toBe(0);
        const result = mirror(["fetch", "--depth", "3", url, "v1"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("a mirror of depth 2 cannot serve");
    });
});

describe("git mirror fetch <url>", () => {
    it("holds every branch and tag, and no pull request's ref", () => {
        const work = upstream(id);
        const result = report(["fetch", url]);
        expect(result.code).toBe(0);
        expect(result.json).toMatchObject({ ok: true, profile: "full" });
        const dir = mirrorDir(id);
        expect(names(dir)).toEqual([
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
        expect(names(dir)).toEqual(["refs/heads/main", "refs/tags/v1"]);
        expect(git(["rev-parse", "main"], dir)).toBe(
            git(["rev-parse", "main"], work),
        );
    });

    it("makes no connection for refs a full mirror holds", () => {
        upstream(id);
        mirror(["fetch", url]);
        const before = sshLog().length;
        expect(mirror(["fetch", "--depth", "1", url, "v1", "main"]).code).toBe(
            0,
        );
        expect(sshLog().length).toBe(before);
    });

    it("makes a partial mirror full, and never the reverse", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        expect(report(["fetch", url]).json.profile).toBe("full");
        const dir = mirrorDir(id);
        expect(git(["rev-parse", "--is-shallow-repository"], dir)).toBe(
            "false",
        );
        expect(git(["rev-list", "--count", "main"], dir)).toBe("2");
        expect(config(dir, "mirror.depth")).toBeUndefined();
        expect(report(["fetch", "--depth", "1", url, "v2"]).json.profile).toBe(
            "full",
        );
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
        const result = report(["fetch", url]);
        expect(result.code).toBe(1);
        expect(result.json).toMatchObject({ ok: false, identity: id });
        expect(result.err).toContain("could not fetch from upstream");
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

    it("never acts on the repository GIT_DIR names", () => {
        // As a Git hook that runs git-mirror would have it set.
        upstream(id);
        const caller = join(root, "caller");
        git(["init", "--quiet", caller]);
        const before = readFileSync(join(caller, ".git", "config"), "utf8");
        const result = mirror(["fetch", "--depth", "1", url, "v1"], {
            GIT_DIR: join(caller, ".git"),
        });
        expect(result.code).toBe(0);
        expect(readFileSync(join(caller, ".git", "config"), "utf8")).toBe(
            before,
        );
        expect(names(mirrorDir(id))).toEqual(["refs/tags/v1"]);
    });
});

describe("git mirror fetch's formats", () => {
    it("prints the path first, then each ref, as text", () => {
        upstream(id);
        const result = mirror(["fetch", url, "v1"]);
        const [path, line] = result.out.split("\n");
        expect(path).toBe(mirrorDir(id));
        expect(line).toMatch(/^fetched +refs\/tags\/v1 +[0-9a-f]{40}$/);
        expect(mirror(["fetch", "--quiet", url, "v1"]).out).toBe("");
    });

    it("prints porcelain records, and NUL-terminated ones with -z", () => {
        upstream(id);
        const porcelain = mirror(["fetch", "--porcelain", url, "v1"]).out;
        const [head = "", ref = ""] = porcelain.split("\n\n");
        expect(head.split("\n")).toContain(`path ${mirrorDir(id)}`);
        expect(head.split("\n")).toContain("ok true");
        expect(head.split("\n")[0]).toBe(`identity ${id}`);
        expect(ref.split("\n").slice(0, 4)).toEqual([
            "ref refs/tags/v1",
            "request v1",
            "kind tag",
            "status fetched",
        ]);
        const z = mirror(["fetch", "-z", url, "v1"]).out;
        expect(z).toContain(`\0path ${mirrorDir(id)}\0`);
        expect(z).not.toContain("\n");
        expect(mirror(["fetch", "--json", "-z", url, "v1"]).code).toBe(2);
    });
});

describe("git mirror fetch's history", () => {
    it("keeps a mirror partial when it cannot be made whole", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v2"]);
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        expect(mirror(["fetch", url]).code).toBe(1);
        const dir = mirrorDir(id);
        expect(config(dir, "mirror.profile")).toBe("partial");
        expect(config(dir, "mirror.depth")).toBe("1");
        // So a deeper request is refused, not served from depth 1.
        const result = mirror(["fetch", "--depth", "2", url, "v2"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("a mirror of depth 1 cannot serve");
    });

    it("fetches the history a held commit lacks for the depth asked", () => {
        // A <- B <- C <- D, upstream.
        const work = upstream(id);
        commit(work, "three");
        commit(work, "four");
        git(["push", "--quiet", "origin", "main"], work);
        const [d = "", c = "", b = ""] = git(
            ["rev-list", "--max-count=3", "main"],
            work,
        ).split("\n");
        // D at depth 2 brings D and C, C without its parent.
        expect(report(["fetch", "--depth", "2", url, d]).code).toBe(0);
        const result = report(["fetch", "--depth", "2", url, c]);
        expect(result.code).toBe(0);
        expect(result.json.refs[0]).toMatchObject({
            ref: c,
            status: "fetched",
        });
        const reader = join(root, "reader");
        git(["init", "--quiet", reader]);
        git(
            ["fetch", "--quiet", "--depth", "2", `file://${mirrorDir(id)}`, c],
            reader,
        );
        expect(git(["rev-list", c], reader).split("\n")).toEqual([c, b]);
    });
});

describe("git mirror fetch, past its time limit", () => {
    it("stops the whole process group, a part deaf to SIGTERM too", () => {
        upstream(id);
        const pids = join(root, "pids");
        const started = Date.now();
        const result = mirror(["fetch", "--depth", "1", url, "v1"], {
            GIT_MIRROR_TIMEOUT: "1",
            GM_SSH_HANG: pids,
        });
        expect(result.code).toBe(1);
        expect(result.err).toContain("gave up after 1.0 seconds");
        expect(Date.now() - started).toBeLessThan(15_000);
        for (const pid of readFileSync(pids, "utf8").trim().split("\n"))
            expect(run(["kill", "-0", pid]).code).not.toBe(0);
        // Nothing is left holding the mirror's lock.
        expect(mirror(["fetch", "--depth", "1", url, "v1"]).code).toBe(0);
    }, 20_000); // One second's limit, then five seconds' grace before SIGKILL.
});
