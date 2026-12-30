// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/evict.test.mts
//
//

// git mirror evict: what has gone unused for 90 days goes, but only once
// upstream is confirmed to still have it. A test ages a use by writing an
// old time into the mirror's config.

import { describe, expect, it } from "bun:test";
import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import {
    commit,
    git,
    mirror,
    mirrorDir,
    refs,
    root,
    sandbox,
    upstream,
    upstreamDir,
} from "./harness.mts";

sandbox();

const url = "https://github.com/o/r";
const id = "github.com/o/r";
const old = String(Math.floor(Date.now() / 1000) - 91 * 86400);
const recent = String(Math.floor(Date.now() / 1000) - 89 * 86400);

const age = (key: string, when = old) =>
    git(["config", key, when], mirrorDir(id));

const tags = () => refs(mirrorDir(id)).map((line) => line.split(" ")[0]);

// The commit a revision names in a repository.
const commitOf = (rev: string, repo: string) =>
    git(["rev-parse", `${rev}^{commit}`], repo);

describe("git mirror evict, pinned", () => {
    it("removes a tag unused for 90 days that upstream still has", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v1", "v2"]);
        age("mirror.v1.used");
        age("mirror.v2.used", recent);
        const result = mirror(["evict"]);
        expect(result).toEqual({
            code: 0,
            out: "removed github.com/o/r tag v1",
            err: "",
        });
        expect(tags()).toEqual(["refs/tags/v2"]);
        expect(
            git(["config", "--get-regexp", "^mirror\\."], mirrorDir(id)),
        ).not.toContain("mirror.v1.");
    });

    it("keeps a tag upstream has moved, or lost", () => {
        const work = upstream(id);
        mirror(["fetch", "--pinned", url, "v1", "v2"]);
        age("mirror.v1.used");
        age("mirror.v2.used");
        commit(work, "three");
        git(["tag", "--force", "v2"], work);
        git(["push", "--quiet", "--force", "origin", "v2"], work);
        git(["push", "--quiet", "origin", "--delete", "v1"], work);
        const result = mirror(["evict"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("tag v1 unused, but kept");
        expect(result.err).toContain("tag v2 unused, but kept");
        expect(tags()).toEqual(["refs/tags/v1", "refs/tags/v2"]);
    });

    it("keeps every tag when upstream cannot be reached", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v1"]);
        age("mirror.v1.used");
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const result = mirror(["evict"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("upstream could not confirm");
        expect(tags()).toEqual(["refs/tags/v1"]);
    });

    it("removes a mirror left with no tag, and its empty directories", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v1"]);
        age("mirror.v1.used");
        const result = mirror(["evict"]);
        expect(result.out).toBe(
            "removed github.com/o/r tag v1\nremoved github.com/o/r",
        );
        expect(existsSync(mirrorDir(id))).toBe(false);
        expect(
            existsSync(join(root, "cache", "git", "mirror", "github.com")),
        ).toBe(false);
    });

    it("falls back on the mirror's own use for a tag with no record", () => {
        upstream(id);
        mirror(["fetch", "--pinned", url, "v1"]);
        git(["config", "--unset", "mirror.v1.used"], mirrorDir(id));
        age("mirror.used", recent);
        expect(mirror(["evict"]).out).toBe("");
        age("mirror.used");
        expect(mirror(["evict"]).out).toContain("removed github.com/o/r");
    });
});

describe("git mirror evict, full", () => {
    it("removes a mirror unused for 90 days once refreshed", () => {
        upstream(id);
        mirror(["fetch", url]);
        age("mirror.used");
        expect(mirror(["evict"])).toEqual({
            code: 0,
            out: "removed github.com/o/r",
            err: "",
        });
        expect(existsSync(mirrorDir(id))).toBe(false);
    });

    it("keeps a recently used mirror", () => {
        upstream(id);
        mirror(["fetch", url]);
        age("mirror.used", recent);
        expect(mirror(["evict"]).out).toBe("");
        expect(existsSync(mirrorDir(id))).toBe(true);
    });

    it("keeps a mirror whose upstream cannot be reached", () => {
        upstream(id);
        mirror(["fetch", url]);
        age("mirror.used");
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const result = mirror(["evict"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("unused, but kept");
        expect(existsSync(mirrorDir(id))).toBe(true);
    });
});

describe("git mirror evict, kept commits", () => {
    it("keeps a mirror with no tag while it keeps a commit", () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        mirror(["fetch", "--pinned", "--commit", url, a]);
        expect(mirror(["evict"])).toEqual({ code: 0, out: "", err: "" });
        expect(tags()).toEqual([`refs/git-mirror/commits/${a}`]);
    });

    it("removes an unused full mirror whose kept commits a branch holds", () => {
        const work = upstream(id);
        mirror(["fetch", url]);
        const head = commitOf("main", work);
        mirror(["fetch", "--commit", url, head]);
        age("mirror.used");
        age(`mirror-commit.${head}.used`);
        expect(mirror(["evict"])).toEqual({
            code: 0,
            out: "removed github.com/o/r",
            err: "",
        });
        expect(existsSync(mirrorDir(id))).toBe(false);
    });
});

describe("git mirror evict --dry-run", () => {
    it("removes nothing and prints what it would", () => {
        upstream(id);
        upstream("github.com/o/pinned");
        mirror(["fetch", url]);
        mirror(["fetch", "--pinned", "https://github.com/o/pinned", "v1"]);
        age("mirror.used");
        git(
            ["config", "mirror.v1.used", old],
            mirrorDir("github.com/o/pinned"),
        );
        const result = mirror(["evict", "--dry-run"]);
        expect(result.code).toBe(0);
        expect(result.out.split("\n").sort()).toEqual([
            "would remove github.com/o/pinned tag v1",
            "would remove github.com/o/r, once refreshed",
        ]);
        expect(existsSync(mirrorDir(id))).toBe(true);
        expect(refs(mirrorDir("github.com/o/pinned")).length).toBe(1);
    });

    it("refuses any other argument", () => {
        expect(mirror(["evict", "--force"]).code).toBe(2);
    });
});
