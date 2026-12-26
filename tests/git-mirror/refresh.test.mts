// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/refresh.test.mts
//
//

// git mirror refresh: every `full` mirror is fetched and no `pinned` one,
// and a refresh is no use of a mirror.

import { describe, expect, it } from "bun:test";
import {
    commit,
    config,
    git,
    mirror,
    mirrorDir,
    sandbox,
    sshLog,
    upstream,
} from "./harness.mts";

sandbox();

describe("git mirror refresh", () => {
    it("fetches the full mirrors only, recording no use", () => {
        const work = upstream("github.com/o/full");
        upstream("github.com/o/pinned");
        mirror(["fetch", "https://github.com/o/full"]);
        mirror(["fetch", "--pinned", "https://github.com/o/pinned", "v1"]);
        const full = mirrorDir("github.com/o/full");
        git(["config", "mirror.used", "123"], full);
        commit(work, "three");
        git(["push", "--quiet", "origin", "main"], work);

        const before = sshLog().length;
        expect(mirror(["refresh"])).toEqual({ code: 0, out: "", err: "" });
        const made = sshLog().slice(before);
        expect(made).toEqual(["github.com git-upload-pack 'o/full.git'"]);
        expect(git(["rev-parse", "main"], full)).toBe(
            git(["rev-parse", "main"], work),
        );
        expect(config(full, "mirror.used")).toBe("123");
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
