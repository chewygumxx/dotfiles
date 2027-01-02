// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/codex-wrap.test.mts
//
//

// The zsh wrapper for Codex: --no-daemon under tmux only, never under
// herdr, so that each Codex runs its own hooks in its own pane.

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
    chmodSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const wrap = join(import.meta.dir, "..", "home", "dot_config", "zsh", "wrap");

let root = "";

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "codex-wrap."));
    mkdirSync(join(root, "bin"));
    const codex = join(root, "bin", "codex");
    writeFileSync(codex, '#!/bin/sh\nprintf "%s\\n" "$*"\n');
    chmodSync(codex, 0o755);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

// Runs `codex <args>` in zsh, through the wrapper, with this environment.
const codex = (args: string, env: Record<string, string>) => {
    const result = Bun.spawnSync(
        [
            "zsh",
            "-f",
            "-c",
            `fpath=(${wrap} $fpath); autoload -Uz codex; codex ${args}`,
        ],
        { env: { PATH: `${join(root, "bin")}:/usr/bin:/bin`, ...env } },
    );
    return { code: result.exitCode, out: result.stdout.toString().trim() };
};

describe("codex", () => {
    it("under tmux, runs without the shared background server", () => {
        expect(codex("resume x", { TMUX: "/tmp/s,1,0" })).toEqual({
            code: 0,
            out: "--no-daemon resume x",
        });
    });

    it("under tmux, already told, gives the option once", () => {
        expect(codex("--no-daemon resume x", { TMUX: "/tmp/s,1,0" })).toEqual({
            code: 0,
            out: "--no-daemon resume x",
        });
    });

    it("under herdr, runs as it is, even with $TMUX set", () => {
        expect(
            codex("resume x", { TMUX: "/tmp/s,1,0", HERDR_ENV: "1" }),
        ).toEqual({
            code: 0,
            out: "resume x",
        });
    });

    it("outside tmux, runs as it is", () => {
        expect(codex("exec y", {})).toEqual({ code: 0, out: "exec y" });
    });
});
