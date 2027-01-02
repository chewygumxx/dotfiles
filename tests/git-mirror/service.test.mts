// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/service.test.mts
//
//

// git-mirror.service: its commands run in order, as the user's systemd runs
// them each day, with the environment the unit sets and so with no more on
// PATH than the home's ~/.local/bin and the system's own directories.

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
    commit,
    git,
    mirror,
    mirrorDir,
    refs,
    root,
    run,
    sandbox,
    upstream,
} from "./harness.mts";

sandbox();

const unit = readFileSync(
    join(
        import.meta.dir,
        "..",
        "..",
        "home",
        "dot_config",
        "systemd",
        "user",
        "git-mirror.service",
    ),
    "utf8",
);

// Every value the unit gives a key, with %h, the home, expanded.
const settings = (key: string) =>
    unit
        .split("\n")
        .filter((line) => line.startsWith(`${key}=`))
        .map((line) =>
            line.slice(key.length + 1).replaceAll("%h", join(root, "home")),
        );

// The environment the unit sets.
const environment = () =>
    Object.fromEntries(
        settings("Environment").map((setting) => {
            const equals = setting.indexOf("=");
            return [setting.slice(0, equals), setting.slice(equals + 1)];
        }),
    );

// Each command the unit runs, without the `-` that lets it fail.
const commands = () =>
    settings("ExecStart").map((line) => line.replace(/^-/, "").split(/\s+/));

const old = String(Math.floor(Date.now() / 1000) - 91 * 86400);

describe("git-mirror.service", () => {
    it("puts only the home's bin and the system's on PATH", () => {
        expect(environment().PATH).toBe(
            `${join(root, "home", ".local", "bin")}:/usr/local/bin:/usr/bin`,
        );
        expect(commands().map((argv) => argv.slice(1))).toEqual([
            ["fetch", "--all"],
            ["cleanup"],
        ]);
    });

    it("refreshes, then evicts, with nothing more on PATH", () => {
        upstream("github.com/o/full");
        mirror(["fetch", "https://github.com/o/full"]);
        const work = upstream("github.com/o/pinned");
        mirror([
            "fetch",
            "--depth",
            "1",
            "https://github.com/o/pinned",
            "v1",
            "v2",
        ]);
        const pinned = mirrorDir("github.com/o/pinned");
        git(["config", "mirror-ref.refs/tags/v1.used", old], pinned);
        commit(work, "three");
        git(["tag", "--force", "v2"], work);
        git(["push", "--quiet", "--force", "origin", "v2"], work);

        const [refreshed, cleaned] = commands().map((argv) =>
            run(argv, environment()),
        );
        expect(refreshed).toMatchObject({ code: 0, err: "" });
        expect(refreshed?.out).toContain(
            "moved    github.com/o/pinned refs/tags/v2",
        );
        expect(cleaned).toEqual({
            code: 0,
            out: "removed github.com/o/pinned refs/tags/v1",
            err: "",
        });
        expect(refs(pinned).map((line) => line.split(" ")[0])).toEqual([
            "refs/tags/v2",
        ]);
        expect(git(["rev-parse", "v2"], pinned)).toBe(
            git(["rev-parse", "v2"], work),
        );
    });
});
