// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/clone.test.mts
//
//

// git mirror clone: the clone borrows the mirror's objects and copies them
// in, so it depends on nothing in the cache, and any failure of the cache
// leaves an ordinary clone. A mirror cloned from is full.

import { describe, expect, it } from "bun:test";
import {
    chmodSync,
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
} from "node:fs";
import { join } from "node:path";
import {
    config,
    git,
    inodes,
    mirror,
    mirrorDir,
    root,
    run,
    sandbox,
    upstream,
} from "./harness.mts";

sandbox();

const url = "git@github.com:o/r.git";
const id = "github.com/o/r";

describe("git mirror clone", () => {
    it("clones from <url>, owning every object, sharing no file", () => {
        const work = upstream(id);
        const dest = join(root, "dest");
        const trace = join(root, "trace");
        const result = mirror(["clone", url, dest], { GIT_TRACE: trace });
        expect(result.code).toBe(0);
        // The clone did borrow from the mirror.
        expect(readFileSync(trace, "utf8")).toContain(
            `git clone --reference-if-able ${mirrorDir(id)} --dissociate -- ${url} ${dest}`,
        );
        expect(config(dest, "remote.origin.url")).toBe(url);
        expect(
            existsSync(join(dest, ".git", "objects", "info", "alternates")),
        ).toBe(false);
        expect(git(["rev-parse", "HEAD"], dest)).toBe(
            git(["rev-parse", "HEAD"], work),
        );
        expect(git(["fsck", "--no-progress"], dest)).toBe("");

        const shared = inodes(join(dest, ".git", "objects")).intersection(
            inodes(join(mirrorDir(id), "objects")),
        );
        expect(shared.size).toBe(0);
        expect(config(mirrorDir(id), "mirror.profile")).toBe("full");
    });

    it("survives the mirror's removal afterwards", () => {
        upstream(id);
        const dest = join(root, "dest");
        mirror(["clone", url, dest]);
        rmSync(join(root, "cache"), { recursive: true });
        expect(git(["fsck", "--no-progress"], dest)).toBe("");
        expect(git(["log", "--oneline"], dest).split("\n").length).toBe(2);
    });

    it("passes the options after <dir> to git clone", () => {
        upstream(id);
        const dest = join(root, "dest");
        expect(mirror(["clone", url, dest, "--branch", "feature"]).code).toBe(
            0,
        );
        expect(git(["branch", "--show-current"], dest)).toBe("feature");
    });

    it("clones into git's own default directory without <dir>", () => {
        upstream(id);
        expect(mirror(["clone", url]).code).toBe(0);
        expect(existsSync(join(root, "r", ".git"))).toBe(true);
    });

    it("still clones, with a warning, when the cache is unwritable", () => {
        upstream(id);
        mkdirSync(join(root, "cache"));
        chmodSync(join(root, "cache"), 0o555);
        const dest = join(root, "dest");
        const result = mirror(["clone", url, dest]);
        expect(result.code).toBe(0);
        expect(result.err).toContain("cloning without a fresh mirror");
        expect(git(["rev-parse", "--verify", "HEAD"], dest)).not.toBe("");
    });

    it("clones an address with no mirror as git clone would", () => {
        const work = upstream(id);
        const dest = join(root, "dest");
        const bare = join(root, "upstream", `${id}.git`);
        expect(mirror(["clone", bare, dest]).code).toBe(0);
        expect(git(["rev-parse", "HEAD"], dest)).toBe(
            git(["rev-parse", "HEAD"], work),
        );
        expect(existsSync(join(root, "cache"))).toBe(false);
    });

    it("fails as git clone fails, for an upstream that is missing", () => {
        const result = mirror(["clone", url, join(root, "dest")]);
        expect(result.code).not.toBe(0);
        expect(existsSync(join(root, "dest"))).toBe(false);
    });

    it("makes a partial mirror full, to clone from it whole", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        const dest = join(root, "dest");
        const trace = join(root, "trace");
        expect(mirror(["clone", url, dest], { GIT_TRACE: trace }).code).toBe(0);
        expect(readFileSync(trace, "utf8")).toContain("--reference-if-able");
        expect(config(mirrorDir(id), "mirror.profile")).toBe("full");
        expect(git(["rev-parse", "--is-shallow-repository"], dest)).toBe(
            "false",
        );
        expect(
            run(["git", "-C", dest, "log", "--oneline"]).out.split("\n").length,
        ).toBe(2);
    });

    it("records the clone, as a request of the mirror", () => {
        upstream(id);
        mirror(["clone", url, join(root, "dest")]);
        const cloned = Number(config(mirrorDir(id), "mirror.cloned"));
        expect(Math.abs(cloned - Date.now() / 1000)).toBeLessThan(60);
    });

    it("passes the options after -- to git clone, with no <dir>", () => {
        upstream(id);
        expect(mirror(["clone", url, "--", "--branch", "feature"]).code).toBe(
            0,
        );
        expect(git(["branch", "--show-current"], join(root, "r"))).toBe(
            "feature",
        );
    });
});
