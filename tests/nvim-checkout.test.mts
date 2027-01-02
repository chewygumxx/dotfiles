// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/nvim-checkout.test.mts
//
//

// run_before_retire-nvim-checkout: retiring the nvim-config checkout in
// ~/.config/nvim, unless that would lose something.

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(
    import.meta.dir,
    "..",
    "home",
    ".chezmoiscripts",
    "run_before_retire-nvim-checkout",
);

// Git that reads none of the machine's configuration, so no hook, signing
// key or default branch of the user's reaches the fixtures.
const env = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.invalid",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.invalid",
};

let root = "";
let home = "";
let nvim = "";

const git = (...args: string[]) => {
    const result = Bun.spawnSync(["git", "-C", nvim, ...args], { env });
    if (result.exitCode !== 0) {
        throw new Error(`git ${args.join(" ")}: ${result.stderr.toString()}`);
    }
    return result.stdout.toString();
};

const write = (path: string, text = "x\n") => {
    mkdirSync(join(nvim, path, ".."), { recursive: true });
    writeFileSync(join(nvim, path), text);
};

const retire = () => {
    const result = Bun.spawnSync(["bash", script], {
        env: { ...env, CHEZMOI_DEST_DIR: home },
    });
    return { code: result.exitCode, err: result.stderr.toString() };
};

// A checkout of a bare "remote", everything committed and pushed, holding
// an ignored node_modules/ and a per-host .env.
beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "nvim-checkout."));
    home = join(root, "home");
    nvim = join(home, ".config", "nvim");
    const remote = join(root, "nvim-config.git");
    Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "main", remote], {
        env,
    });
    mkdirSync(nvim, { recursive: true });
    git("init", "-q", "-b", "main");
    git("remote", "add", "origin", remote);
    write("init.lua");
    write("tests/test_init.lua");
    write(".gitignore", "node_modules/\n.env*\n");
    git("add", ".");
    git("commit", "-q", "-m", "init");
    git("push", "-q", "origin", "main");
    write("node_modules/pkg/index.js");
    write(".env");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("run_before_retire-nvim-checkout", () => {
    it("does nothing when ~/.config/nvim is no checkout", () => {
        rmSync(join(nvim, ".git"), { recursive: true });
        expect(retire().code).toBe(0);
        expect(existsSync(join(nvim, "init.lua"))).toBe(true);
    });

    it("deletes a clean checkout's tracked files and .git", () => {
        const { code } = retire();
        expect(code).toBe(0);
        for (const path of [".git", "init.lua", "tests", ".gitignore"]) {
            expect(existsSync(join(nvim, path))).toBe(false);
        }
        for (const path of [".env", "node_modules/pkg/index.js"]) {
            expect(existsSync(join(nvim, path))).toBe(true);
        }
    });

    const refusals: [string, () => void, string][] = [
        ["a changed file", () => write("init.lua", "changed\n"), "uncommitted"],
        ["an untracked file", () => write("lua/new.lua"), "untracked"],
        [
            "a stash",
            () => {
                write("init.lua", "stashed\n");
                git("stash", "-q");
            },
            "stashes",
        ],
        [
            "a commit on no remote",
            () => {
                write("lua/new.lua");
                git("add", ".");
                git("commit", "-q", "-m", "local");
            },
            "commits on no remote",
        ],
    ];

    it("fails, deleting nothing, when git cannot read the checkout", () => {
        writeFileSync(join(nvim, ".git", "HEAD"), "garbage\n");
        expect(retire().code).not.toBe(0);
        expect(existsSync(join(nvim, "tests/test_init.lua"))).toBe(true);
    });

    for (const [what, make, named] of refusals) {
        it(`fails, deleting nothing, over ${what}`, () => {
            make();
            const { code, err } = retire();
            expect(code).toBe(1);
            expect(err).toContain(named);
            expect(existsSync(join(nvim, ".git"))).toBe(true);
            expect(existsSync(join(nvim, "tests/test_init.lua"))).toBe(true);
        });
    }
});
