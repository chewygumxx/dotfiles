// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/python-tools-install.test.mts
//
//

// The chezmoi script that installs the Python tools: rendered from this
// checkout, as chezmoi renders it, then run with uv's tools directory and
// its directory of commands sent into a temporary root, so that it installs
// git-mirror there, a command that runs with nothing but the system's own
// directories on PATH.

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repository = join(import.meta.dir, "..");
const template = join(
    repository,
    "home",
    ".chezmoiscripts",
    "run_onchange_after_python-tools-install.tmpl",
);

let root = "";

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "python-tools-install."));
    writeFileSync(join(root, "chezmoi.toml"), "");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

// The script as chezmoi renders it for a host's OS.
const render = (os = "linux") => {
    const result = Bun.spawnSync(
        [
            "chezmoi",
            "--config",
            join(root, "chezmoi.toml"),
            "--source",
            join(repository, "home"),
            "execute-template",
            "--override-data",
            JSON.stringify({ chezmoi: { os } }),
            "--file",
            template,
        ],
        { cwd: repository },
    );
    if (result.exitCode !== 0)
        throw new Error(`chezmoi: ${result.stderr.toString()}`);
    return result.stdout.toString();
};

// The digest the script carries, which chezmoi runs it again on.
const digest = (script: string) => script.match(/^# {3}([0-9a-f]{64})$/m)?.[1];

describe("run_onchange_after_python-tools-install", () => {
    it("installs git-mirror, which runs with only the system's PATH", () => {
        const script = join(root, "install");
        writeFileSync(script, render());
        const bin = join(root, "bin");
        const installed = Bun.spawnSync(["sh", script], {
            env: {
                ...process.env,
                UV_TOOL_DIR: join(root, "tools"),
                UV_TOOL_BIN_DIR: bin,
            },
        });
        expect(installed.stderr.toString()).toBe("");
        expect(installed.exitCode).toBe(0);
        expect(existsSync(join(root, "tools", "dotfiles"))).toBe(true);

        // Its environment holds uv.lock's runtime versions, and no others.
        const exported = Bun.spawnSync(
            [
                "uv",
                "export",
                "--quiet",
                "--locked",
                "--no-dev",
                "--no-emit-project",
                "--no-hashes",
            ],
            { cwd: repository },
        );
        const frozen = Bun.spawnSync([
            "uv",
            "pip",
            "freeze",
            "--python",
            join(root, "tools", "dotfiles", "bin", "python"),
        ]);
        const pins = (text: Buffer) =>
            text
                .toString()
                .split("\n")
                .filter((line) => /^[A-Za-z0-9._-]+==/.test(line))
                .map((line) => line.toLowerCase())
                .sort();
        expect(
            pins(frozen.stdout).filter((p) => !p.startsWith("dotfiles==")),
        ).toEqual(pins(exported.stdout));

        const info = Bun.spawnSync(
            [
                join(bin, "git-mirror"),
                "info",
                "--json",
                "https://github.com/o/r",
            ],
            { env: { PATH: "/usr/bin", HOME: join(root, "home") } },
        );
        expect(info.exitCode).toBe(0);
        expect(JSON.parse(info.stdout.toString()).path).toBe(
            join(
                root,
                "home",
                ".cache",
                "git",
                "mirror",
                "github.com",
                "o",
                "r.git",
            ),
        );
    });

    it("carries a digest of the package, and Termux's Python on Android", () => {
        const linux = render();
        const android = render("android");
        expect(digest(linux)).toMatch(/^[0-9a-f]{64}$/);
        expect(digest(android)).toBe(digest(linux));
        expect(linux).toMatch(/--managed-python --python "3\.[0-9]+"/);
        expect(android).toContain("--no-managed-python --python python3");
    });
});
