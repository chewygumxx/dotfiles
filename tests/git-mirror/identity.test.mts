// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/identity.test.mts
//
//

// git-mirror's identity: every spelling of an address on one of the four
// hosts gives the same mirror, and anything else gives none.

import { describe, expect, it } from "bun:test";
import { join } from "node:path";
import { mirror, root, sandbox } from "./harness.mts";

sandbox();

const path = (url: string, extra: Record<string, string> = {}) =>
    mirror(["path", url], extra);

const cached = (id: string) =>
    join(root, "cache", "git", "mirror", `${id}.git`);

describe("git mirror path", () => {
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
        const result = path(url);
        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain("no mirror for");
    });

    it("refuses a usage error with status 2", () => {
        expect(mirror(["path"]).code).toBe(2);
        expect(mirror(["unknown"]).code).toBe(2);
        expect(mirror([]).code).toBe(2);
    });

    it("prints its usage with status 0 when asked", () => {
        const result = mirror(["help"]);
        expect(result.code).toBe(0);
        expect(result.out).toContain("git mirror clone");
    });
});
