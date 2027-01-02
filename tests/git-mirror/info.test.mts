// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/info.test.mts
//
//

// git mirror list and info: what the cache holds, and what one mirror
// records of itself and its refs, read without reaching upstream, in every
// format.

import { describe, expect, it } from "bun:test";
import { renameSync } from "node:fs";
import { join } from "node:path";
import {
    git,
    mirror,
    mirrorDir,
    report,
    root,
    sandbox,
    sshLog,
    upstream,
    upstreamDir,
} from "./harness.mts";

sandbox();

const url = "https://github.com/o/r";
const id = "github.com/o/r";

describe("git mirror list", () => {
    it("lists each mirror with its profile and path", () => {
        upstream(id);
        upstream("github.com/o/full");
        mirror(["fetch", "--depth", "1", url, "v1"]);
        mirror(["fetch", "https://github.com/o/full"]);
        const listed = report(["list"]).json;
        expect(listed.root).toBe(join(root, "cache", "git", "mirror"));
        expect(listed.mirrors).toMatchObject([
            { identity: "github.com/o/full", profile: "full", depth: null },
            { identity: id, profile: "partial", depth: 1, path: mirrorDir(id) },
        ]);
        expect(mirror(["list"]).out.split("\n")).toEqual([
            `github.com/o/full  full  ${mirrorDir("github.com/o/full")}`,
            `${id}  partial  ${mirrorDir(id)}`,
        ]);
    });

    it("lists a repository git-mirror did not make as foreign", () => {
        git(["init", "--quiet", "--bare", mirrorDir("github.com/o/x")]);
        expect(report(["list"]).json.mirrors).toMatchObject([
            { identity: "github.com/o/x", profile: null },
        ]);
    });

    it("prints porcelain records, one per mirror", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        const lines = mirror(["list", "--porcelain"]).out.split("\n");
        expect(lines.slice(0, 5)).toEqual([
            `identity ${id}`,
            `path ${mirrorDir(id)}`,
            "exists true",
            "profile partial",
            "depth 1",
        ]);
        expect(mirror(["list", "-z"]).out).toStartWith(`identity ${id}\0`);
    });
});

describe("git mirror info", () => {
    it("shows a mirror, its records and each ref, asking upstream nothing", () => {
        const work = upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1", "feature"]);
        mirror(["clone", url, join(root, "dest")]);
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const before = sshLog().length;
        const info = report(["info", url]).json;
        expect(sshLog().length).toBe(before);
        const now = Date.now() / 1000;
        expect(info).toMatchObject({
            ok: true,
            identity: id,
            exists: true,
            profile: "full",
            depth: null,
        });
        for (const key of ["created", "fetched", "cloned"])
            expect(Math.abs(info[key] - now)).toBeLessThan(60);
        const feature = git(["rev-parse", "feature"], work);
        expect(info.refs).toContainEqual({
            ref: "refs/heads/feature",
            kind: "branch",
            object: feature,
            used: expect.any(Number),
        });
        expect(info.refs).toContainEqual({
            ref: "refs/heads/main",
            kind: "branch",
            object: git(["rev-parse", "main"], work),
            used: null,
        });
    });

    it("shows only the refs named, as the mirror holds them", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        const info = report(["info", url, "v1", "v9", "1".repeat(40)]).json;
        expect(
            info.refs.map((r: { ref: string; object: string | null }) => [
                r.ref,
                r.object === null,
            ]),
        ).toEqual([
            ["refs/tags/v1", false],
            ["refs/tags/v9", true],
            ["1".repeat(40), true],
        ]);
        expect(mirror(["info", url, "a..b"]).code).toBe(2);
    });

    it("prints text a person reads", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        const lines = mirror(["info", url]).out.split("\n");
        expect(lines).toContain(`path: ${mirrorDir(id)}`);
        expect(lines).toContain("profile: partial");
        expect(lines.at(-1)).toMatch(/^tag +refs\/tags\/v1 +[0-9a-f]{40}$/);
    });
});
