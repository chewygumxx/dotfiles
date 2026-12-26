// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/refresh.test.mts
//
//

// git mirror refresh: every `full` mirror is fetched, and every tag upstream
// has moved in a `pinned` one; a refresh is no use of a mirror.

import { describe, expect, it } from "bun:test";
import {
    commit,
    config,
    git,
    mirror,
    mirrorDir,
    refs,
    sandbox,
    sshLog,
    upstream,
} from "./harness.mts";

sandbox();

describe("git mirror refresh", () => {
    it("fetches the full mirrors, recording no use", () => {
        const work = upstream("github.com/o/full");
        mirror(["fetch", "https://github.com/o/full"]);
        const full = mirrorDir("github.com/o/full");
        git(["config", "mirror.used", "123"], full);
        commit(work, "three");
        git(["push", "--quiet", "origin", "main"], work);

        expect(mirror(["refresh"])).toEqual({ code: 0, out: "", err: "" });
        expect(git(["rev-parse", "main"], full)).toBe(
            git(["rev-parse", "main"], work),
        );
        expect(config(full, "mirror.used")).toBe("123");
    });

    it("brings forward a pinned tag that upstream moved, and only that", () => {
        const work = upstream("github.com/o/pinned");
        mirror([
            "fetch",
            "--pinned",
            "https://github.com/o/pinned",
            "v1",
            "v2",
        ]);
        const pinned = mirrorDir("github.com/o/pinned");
        const v1 = git(["rev-parse", "v1"], pinned);
        commit(work, "three");
        git(["tag", "--force", "v2"], work);
        git(["push", "--quiet", "--force", "origin", "v2"], work);
        // A branch upstream that the mirror never asked for stays out.
        git(["push", "--quiet", "origin", "main"], work);

        expect(mirror(["refresh"]).code).toBe(0);
        expect(git(["rev-parse", "v2"], pinned)).toBe(
            git(["rev-parse", "v2"], work),
        );
        expect(git(["rev-parse", "v1"], pinned)).toBe(v1);
        expect(refs(pinned).map((line) => line.split(" ")[0])).toEqual([
            "refs/tags/v1",
            "refs/tags/v2",
        ]);
        expect(git(["rev-list", "--count", "v2"], pinned)).toBe("1");
    });

    it("leaves a pinned tag that upstream deleted as it is", () => {
        const work = upstream("github.com/o/pinned");
        mirror([
            "fetch",
            "--pinned",
            "https://github.com/o/pinned",
            "v1",
            "v2",
        ]);
        git(["push", "--quiet", "origin", "--delete", "v1"], work);
        expect(mirror(["refresh"]).code).toBe(0);
        expect(refs(mirrorDir("github.com/o/pinned")).length).toBe(2);
    });

    it("makes one listing, and no fetch, for unmoved pinned tags", () => {
        upstream("github.com/o/pinned");
        mirror([
            "fetch",
            "--pinned",
            "https://github.com/o/pinned",
            "v1",
            "v2",
        ]);
        const before = sshLog().length;
        expect(mirror(["refresh"]).code).toBe(0);
        expect(sshLog().slice(before)).toEqual([
            "github.com git-upload-pack 'o/pinned.git'",
        ]);
    });

    it("carries on past a mirror it cannot refresh, and reports it", () => {
        upstream("github.com/o/one");
        mirror(["fetch", "https://github.com/o/one"]);
        mirror(["fetch", "https://github.com/o/gone"]);
        const result = mirror(["refresh"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("github.com/o/gone: could not refresh");
        expect(result.err).not.toContain("o/one");
    });

    it("does nothing in an empty cache", () => {
        expect(mirror(["refresh"]).code).toBe(0);
    });
});
