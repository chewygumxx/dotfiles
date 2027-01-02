// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/identity.test.mts
//
//

// git-mirror's identity: every spelling of an address on one of the four
// hosts gives the same mirror, as `git mirror info` shows it, and anything
// else gives none.

import { describe, expect, it } from "bun:test";
import { join } from "node:path";
import { mirror, report, root, sandbox } from "./harness.mts";

sandbox();

// The path info reports for an address, or the failure.
const path = (url: string, extra: Record<string, string> = {}) => {
    const result = report(["info", url], extra);
    return { code: result.code, out: result.json?.path ?? "", err: result.err };
};

const cached = (id: string) =>
    join(root, "cache", "git", "mirror", `${id}.git`);

describe("git mirror info's identity", () => {
    it.each([
        ["git@github.com:jdx/mise.git", "github.com/jdx/mise"],
        ["https://github.com/jdx/mise", "github.com/jdx/mise"],
        ["ssh://git@github.com:22/JDX/Mise.git/", "github.com/jdx/mise"],
        [
            "https://someone@GitHub.com/jdx/mise.git?x=1#y",
            "github.com/jdx/mise",
        ],
        ["git+ssh://git@github.com/jdx/mise", "github.com/jdx/mise"],
        ["git@github.com:/jdx/mise.git", "github.com/jdx/mise"],
        ["github.com:jdx/mise", "github.com/jdx/mise"],
        [
            "https://github.com/chewygumxx/.github",
            "github.com/chewygumxx/.github",
        ],
        [
            "https://gist.github.com/someone/0123ABCD",
            "gist.github.com/0123abcd",
        ],
        ["git@gist.github.com:0123abcd.git", "gist.github.com/0123abcd"],
        ["git@gitlab.com:group/sub/repo.git", "gitlab.com/group/sub/repo"],
        ["https://gitlab.com/group/repo", "gitlab.com/group/repo"],
        [
            "ssh://git@codeberg.org:2222/owner/repo.git",
            "codeberg.org/owner/repo",
        ],
        ["https://codeberg.org/Owner/Repo", "codeberg.org/owner/repo"],
    ])("maps %s to %s", (url, id) => {
        expect(path(url)).toEqual({ code: 0, out: cached(id), err: "" });
        // A mirror not yet made has its path all the same.
        expect(report(["info", url]).json.exists).toBe(false);
    });

    it("expands an insteadOf shorthand as Git does", () => {
        const result = path("gh:jdx/mise", {
            GIT_CONFIG_COUNT: "1",
            GIT_CONFIG_KEY_0: "url.git@github.com:.insteadOf",
            GIT_CONFIG_VALUE_0: "gh:",
        });
        expect(result.out).toBe(cached("github.com/jdx/mise"));
    });

    it.each([
        "/home/someone/repo",
        "./repo",
        "file:///home/someone/repo.git",
        "https://example.org/owner/repo",
        "https://github.com/owner",
        "https://github.com/owner/repo/tree",
        "https://codeberg.org/owner",
        "https://gitlab.com/group",
        "https://gitlab.com/group/repo/-/tree/main",
        "https://gist.github.com/someone/not-hex",
        "https://gist.github.com/a/b/c",
        "https://github.com/owner/../repo",
        "https://github.com/owner//repo",
        "https://github.com/owner/./repo",
        "ftp://github.com/owner/repo",
    ])("gives no mirror for %s", (url) => {
        const result = report(["info", url]);
        expect(result.code).toBe(1);
        expect(result.json).toEqual({
            version: 1,
            ok: false,
            error: `no mirror for ${url}`,
        });
        expect(result.err).toContain("no mirror for");
    });
});

describe("git mirror", () => {
    it("refuses a usage error with status 2", () => {
        expect(mirror(["info"]).code).toBe(2);
        expect(mirror(["unknown"]).code).toBe(2);
        expect(mirror(["fetch"]).code).toBe(2);
        expect(mirror(["fetch", "--all", "https://github.com/o/r"]).code).toBe(
            2,
        );
    });

    it("prints its usage with status 0 when asked, by -h", () => {
        const result = mirror(["-h"]);
        expect(result.code).toBe(0);
        expect(result.out).toStartWith(
            "Usage: git mirror [<options>] <command> [<args>]",
        );
        expect(result.out).toContain("clone");
        expect(mirror(["fetch", "-h"]).out).toContain("--[no-]quiet");
    });

    it("prints its version", () => {
        expect(mirror(["--version"]).out).toMatch(/^git mirror \d+\.\d+\.\d+$/);
    });
});
