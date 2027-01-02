// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/refresh.test.mts
//
//

// git mirror fetch --all: every full mirror is fetched, and every tag and
// branch upstream has moved in a partial one; a commit never moves, and a
// refresh is no request of a mirror.

import { describe, expect, it } from "bun:test";
import {
    commit,
    config,
    git,
    mirror,
    mirrorDir,
    refs,
    report,
    sandbox,
    sshLog,
    upstream,
} from "./harness.mts";

sandbox();

const partial = "https://github.com/o/partial";
const names = (repo: string) => refs(repo).map((line) => line.split(" ")[0]);

describe("git mirror fetch --all", () => {
    it("fetches the full mirrors, recording no request", () => {
        const work = upstream("github.com/o/full");
        mirror(["fetch", "https://github.com/o/full"]);
        const full = mirrorDir("github.com/o/full");
        git(["config", "mirror.fetched", "123"], full);
        commit(work, "three");
        git(["push", "--quiet", "origin", "main"], work);

        const result = report(["fetch", "--all"]);
        expect(result.code).toBe(0);
        expect(result.json.mirrors).toMatchObject([
            { identity: "github.com/o/full", moved: [], error: null },
        ]);
        expect(git(["rev-parse", "main"], full)).toBe(
            git(["rev-parse", "main"], work),
        );
        expect(config(full, "mirror.fetched")).toBe("123");
    });

    it("brings forward a tag and a branch upstream moved, and only those", () => {
        const work = upstream("github.com/o/partial");
        mirror(["fetch", "--depth", "1", partial, "v1", "v2", "feature"]);
        const dir = mirrorDir("github.com/o/partial");
        const v1 = git(["rev-parse", "v1"], dir);
        commit(work, "three");
        git(["tag", "--force", "v2"], work);
        git(
            ["push", "--quiet", "--force", "origin", "v2", "HEAD:feature"],
            work,
        );
        // A branch upstream that the mirror never asked for stays out.
        git(["push", "--quiet", "origin", "main"], work);

        const result = report(["fetch", "--all"]);
        expect(result.code).toBe(0);
        expect(result.json.mirrors[0].moved).toEqual([
            "refs/heads/feature",
            "refs/tags/v2",
        ]);
        expect(git(["rev-parse", "v2"], dir)).toBe(
            git(["rev-parse", "v2"], work),
        );
        expect(git(["rev-parse", "feature"], dir)).toBe(
            git(["rev-parse", "v2"], work),
        );
        expect(git(["rev-parse", "v1"], dir)).toBe(v1);
        expect(names(dir)).toEqual([
            "refs/heads/feature",
            "refs/tags/v1",
            "refs/tags/v2",
        ]);
        expect(git(["rev-list", "--count", "v2"], dir)).toBe("1");
    });

    it("leaves a tag that upstream deleted as it is", () => {
        const work = upstream("github.com/o/partial");
        mirror(["fetch", "--depth", "1", partial, "v1", "v2"]);
        git(["push", "--quiet", "origin", "--delete", "v1"], work);
        expect(mirror(["fetch", "--all"]).code).toBe(0);
        expect(names(mirrorDir("github.com/o/partial"))).toEqual([
            "refs/tags/v1",
            "refs/tags/v2",
        ]);
    });

    it("makes one listing, and no fetch, for unmoved refs", () => {
        upstream("github.com/o/partial");
        mirror(["fetch", "--depth", "1", partial, "v1", "v2"]);
        const before = sshLog().length;
        expect(mirror(["fetch", "--all"]).code).toBe(0);
        expect(sshLog().slice(before)).toEqual([
            "github.com git-upload-pack 'o/partial.git'",
        ]);
    });

    it("makes no connection for a mirror of commits alone", () => {
        const work = upstream("github.com/o/partial");
        const head = git(["rev-parse", "HEAD"], work);
        mirror(["fetch", "--depth", "1", partial, head]);
        const before = sshLog().length;
        expect(mirror(["fetch", "--all"]).code).toBe(0);
        expect(sshLog().length).toBe(before);
    });

    it("carries on past a mirror it cannot refresh, and reports it", () => {
        upstream("github.com/o/one");
        mirror(["fetch", "https://github.com/o/one"]);
        mirror(["fetch", "https://github.com/o/gone"]);
        const result = report(["fetch", "--all"]);
        expect(result.code).toBe(1);
        expect(result.json.ok).toBe(false);
        expect(result.err).toContain("github.com/o/gone: could not fetch");
        expect(result.err).not.toContain("o/one");
    });

    it("does nothing in an empty cache", () => {
        expect(report(["fetch", "--all"])).toMatchObject({
            code: 0,
            json: { ok: true, mirrors: [] },
        });
    });
});
