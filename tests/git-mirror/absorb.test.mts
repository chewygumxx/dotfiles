// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/absorb.test.mts
//
//

// git mirror absorb: a local clone seeds its origin's mirror without the
// network, with only what it records of that remote.

import { describe, expect, it } from "bun:test";
import { join } from "node:path";
import {
    commit,
    config,
    git,
    mirror,
    mirrorDir,
    refs,
    root,
    sandbox,
    sshLog,
    upstream,
} from "./harness.mts";

sandbox();

const url = "git@github.com:o/r.git";
const id = "github.com/o/r";

// A clone of the fixture, with a local branch and a local tag that upstream
// lacks.
const localClone = () => {
    upstream(id);
    const clone = join(root, "clone");
    git(["clone", "--quiet", url, clone]);
    git(["switch", "--quiet", "-c", "local"], clone);
    commit(clone, "unpushed");
    git(["tag", "localtag"], clone);
    return clone;
};

describe("git mirror absorb", () => {
    it("takes the clone's remote-tracking branches, and nothing local", () => {
        const clone = localClone();
        const before = sshLog().length;
        expect(mirror(["absorb", clone]).code).toBe(0);
        expect(sshLog().length).toBe(before);

        const dir = mirrorDir(id);
        expect(refs(dir)).toEqual([
            `refs/heads/feature ${git(["rev-parse", "origin/feature"], clone)}`,
            `refs/heads/main ${git(["rev-parse", "origin/main"], clone)}`,
        ]);
        expect(config(dir, "mirror.profile")).toBe("full");
        expect(git(["cat-file", "-t", "main"], dir)).toBe("commit");
    });

    it("takes a clone's work tree or its .git alike", () => {
        const clone = localClone();
        expect(mirror(["absorb", join(clone, ".git")]).code).toBe(0);
        expect(refs(mirrorDir(id)).length).toBe(2);
    });

    it("refuses a directory with no origin", () => {
        const plain = join(root, "plain");
        git(["init", "--quiet", plain]);
        const result = mirror(["absorb", plain]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("not a clone with an origin");
    });

    it("refuses to fill a pinned mirror", () => {
        const clone = localClone();
        mirror(["fetch", "--pinned", url, "v1"]);
        const result = mirror(["absorb", clone]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("pinned");
    });
});
