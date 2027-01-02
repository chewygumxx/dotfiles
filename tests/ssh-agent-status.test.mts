// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/ssh-agent-status.test.mts
//
//

// ssh-agent-status: the Proton Pass SSH agent's state for Waybar, the
// on-screen notice of its failure, and the login that brings it back.
// Stand-ins for systemctl, journalctl, hyprctl, pkill, sleep and pass-cli
// take their cues from files in $STUB and log their arguments there.

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(
    import.meta.dir,
    "..",
    "home",
    "dot_local",
    "bin",
    "executable_ssh-agent-status",
);

let root = "";
let stub = "";

// Each stand-in logs `<name> <args>` and answers from $STUB.
const standIns: Record<string, string> = {
    // The agent's state is $STUB/state; a restart makes it $STUB/after.
    systemctl: `case "$*" in
*show*) cat "$STUB/state" ;;
*restart*) [ -f "$STUB/after" ] && cp "$STUB/after" "$STUB/state" ;;
esac`,
    journalctl: `cat "$STUB/journal" 2>/dev/null`,
    hyprctl: "",
    pkill: "",
    sleep: "",
    // Logged in when $STUB/session exists; a login creates it unless
    // $STUB/login-fails does.
    "pass-cli": `case "$1" in
info) [ -f "$STUB/session" ] ;;
login) [ ! -f "$STUB/login-fails" ] && touch "$STUB/session" ;;
esac`,
};

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "ssh-agent-status."));
    stub = join(root, "stub");
    mkdirSync(join(root, "bin"));
    mkdirSync(stub);
    for (const [name, body] of Object.entries(standIns))
        writeFileSync(
            join(root, "bin", name),
            `#!/bin/sh\nprintf '%s %s\\n' ${name} "$*" >> "$STUB/log"\n${body}\n`,
            { mode: 0o755 },
        );
    // A Hyprland instance with a live socket, as hyprctl would find it.
    const instance = join(root, "run", "hypr", "abc_123");
    mkdirSync(instance, { recursive: true });
    Bun.spawnSync([
        "python3",
        "-c",
        `import socket; socket.socket(socket.AF_UNIX).bind(${JSON.stringify(join(instance, ".socket.sock"))})`,
    ]);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const given = (files: Record<string, string>) => {
    for (const [name, content] of Object.entries(files))
        writeFileSync(join(stub, name), content);
};

const status = (command: string) => {
    const result = Bun.spawnSync(["bash", script, command], {
        env: {
            PATH: `${join(root, "bin")}:/usr/bin:/bin`,
            HOME: root,
            STUB: stub,
            XDG_RUNTIME_DIR: join(root, "run"),
            PASS_CLI: join(root, "bin", "pass-cli"),
        },
    });
    const logPath = join(stub, "log");
    return {
        code: result.exitCode,
        out: result.stdout.toString().trim(),
        err: result.stderr.toString().trim(),
        log: existsSync(logPath)
            ? readFileSync(logPath, "utf8").trim().split("\n")
            : [],
    };
};

const notLoggedIn = [
    "2026-11-24T04:39:37Z ERROR pass-cli/src/main.rs:360: Command is not logout there is no session",
    "Error: This operation requires an authenticated client",
].join("\n");

describe("ssh-agent-status waybar", () => {
    it.each(["active", "inactive"])("hides the module while %s", (state) => {
        given({ state });
        expect(JSON.parse(status("waybar").out)).toEqual({
            text: "",
            class: state,
        });
    });

    it("warns while the agent has failed for want of a login", () => {
        given({ state: "failed", journal: notLoggedIn });
        const result = status("waybar");
        expect(result.code).toBe(0);
        expect(JSON.parse(result.out)).toEqual({
            text: "SSH ✗",
            class: "failed",
            tooltip:
                "The Proton Pass SSH agent has failed: pass-cli is not logged in.\nClick to log in to Proton Pass and restart it.",
        });
    });

    it("names an unreadable database apart from a missing login", () => {
        given({
            state: "failed",
            journal:
                "    4: Error code 11: database disk image is malformed\nError: Error creating client features",
        });
        expect(JSON.parse(status("waybar").out).tooltip).toContain(
            "local database is unreadable",
        );
    });

    it("quotes pass-cli's own last error line as JSON", () => {
        given({
            state: "failed",
            journal: 'Error: first\nError: a "quoted" \\ reason',
        });
        expect(JSON.parse(status("waybar").out).tooltip).toContain(
            'failed: Error: a "quoted" \\ reason.',
        );
    });

    it("shows a start in progress", () => {
        given({ state: "activating" });
        expect(JSON.parse(status("waybar").out)).toMatchObject({
            text: "SSH …",
            class: "pending",
        });
    });
});

describe("ssh-agent-status notify", () => {
    it("shows the failure through hyprctl and refreshes Waybar", () => {
        given({ state: "failed", journal: notLoggedIn });
        const result = status("notify");
        expect(result.code).toBe(0);
        expect(result.log).toContain("pkill -RTMIN+8 -x waybar");
        const notice = result.log.find((line) => line.startsWith("hyprctl"));
        expect(notice).toStartWith("hyprctl notify 3 20000 0 ");
        expect(notice).toContain("pass-cli is not logged in");
    });

    it("says nothing once the agent is back", () => {
        given({ state: "active" });
        const result = status("notify");
        expect(result.code).toBe(0);
        expect(result.log.some((line) => line.startsWith("hyprctl"))).toBe(
            false,
        );
    });
});

describe("ssh-agent-status login", () => {
    it("logs in, resets and restarts the agent and its socket", () => {
        given({ state: "failed", after: "active" });
        const result = status("login");
        expect(result.code).toBe(0);
        expect(result.out).toContain("The Proton Pass SSH agent is running.");
        const calls = result.log.filter((line) =>
            /^(pass-cli|systemctl --user (reset|start|restart))/.test(line),
        );
        expect(calls).toEqual([
            "pass-cli info",
            "pass-cli login",
            "systemctl --user reset-failed ssh-agent-protonpass.service ssh-agent-protonpass.socket",
            "systemctl --user start ssh-agent-protonpass.socket",
            "systemctl --user restart ssh-agent-protonpass.service",
        ]);
        expect(result.log).toContain("pkill -RTMIN+8 -x waybar");
    });

    it("only restarts when pass-cli is logged in already", () => {
        given({ state: "failed", after: "active", session: "" });
        const result = status("login");
        expect(result.code).toBe(0);
        expect(result.log).not.toContain("pass-cli login");
        expect(result.log).toContain(
            "systemctl --user restart ssh-agent-protonpass.service",
        );
    });

    it("leaves the agent alone when the login fails", () => {
        given({ state: "failed", "login-fails": "" });
        const result = status("login");
        expect(result.code).toBe(1);
        expect(result.err).toContain("pass-cli login failed");
        expect(result.log.some((line) => line.includes("restart"))).toBe(false);
    });

    it("reports an agent that fails again, and why", () => {
        given({ state: "failed", after: "failed", journal: notLoggedIn });
        const result = status("login");
        expect(result.code).toBe(1);
        expect(result.err).toContain(
            "the agent did not come up: pass-cli is not logged in",
        );
    });
});

describe("ssh-agent-status", () => {
    it("refuses a usage error with status 2", () => {
        expect(status("unknown").code).toBe(2);
    });
});
