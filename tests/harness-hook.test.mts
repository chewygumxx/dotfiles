// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/harness-hook.test.mts
//
//

// harness-hook: each harness's hook sent to the host it runs under, herdr
// or tmux, and no other (herdr-to-tmux's D-23, AT-MIG-02's automated part).
// Stand-ins for herdr's script and for h2t record their arguments and the
// payload they were given.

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
    "executable_harness-hook",
);

let root = "";
let log = "";

// A stand-in that appends its name, arguments and standard input to the log.
const standIn = (path: string, name: string) => {
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(
        path,
        `#!/bin/sh\nprintf '%s %s|%s\\n' ${name} "$*" "$(cat)" >> ${JSON.stringify(log)}\n`,
        { mode: 0o755 },
    );
};

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-hook."));
    log = join(root, "log");
    standIn(
        join(root, "claude", "hooks", "herdr-agent-state.sh"),
        "herdr-claude",
    );
    standIn(join(root, "codex", "herdr-agent-state.sh"), "herdr-codex");
    standIn(join(root, "home", ".local", "bin", "h2t"), "h2t");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const hook = (args: string[], env: Record<string, string>) => {
    const result = Bun.spawnSync(["sh", script, ...args], {
        env: {
            PATH: "/usr/bin:/bin",
            HOME: join(root, "home"),
            CLAUDE_CONFIG_DIR: join(root, "claude"),
            CODEX_HOME: join(root, "codex"),
            ...env,
        },
        stdin: new TextEncoder().encode('{"hook_event_name":"SessionStart"}'),
    });
    return {
        code: result.exitCode,
        log: existsSync(log) ? readFileSync(log, "utf8").trim() : "",
    };
};

describe("harness-hook", () => {
    it("under herdr, runs herdr's script with its arguments and the payload", () => {
        expect(hook(["claude", "session"], { HERDR_ENV: "1" })).toEqual({
            code: 0,
            log: 'herdr-claude session|{"hook_event_name":"SessionStart"}',
        });
        rmSync(log);
        expect(hook(["codex", "session"], { HERDR_ENV: "1" }).log).toBe(
            'herdr-codex session|{"hook_event_name":"SessionStart"}',
        );
    });

    it("under herdr, runs nothing for an event herdr has no hook for", () => {
        expect(
            hook(["claude"], { HERDR_ENV: "1", TMUX: "/tmp/s,1,0" }),
        ).toEqual({
            code: 0,
            log: "",
        });
    });

    it("never sends to h2t under herdr, even with $TMUX set", () => {
        expect(
            hook(["claude", "session"], { HERDR_ENV: "1", TMUX: "/tmp/s,1,0" })
                .log,
        ).toBe('herdr-claude session|{"hook_event_name":"SessionStart"}');
    });

    it("under tmux, sends the payload to h2t hook, whatever herdr's arguments", () => {
        expect(hook(["claude", "session"], { TMUX: "/tmp/s,1,0" })).toEqual({
            code: 0,
            log: 'h2t hook claude|{"hook_event_name":"SessionStart"}',
        });
    });

    it("under tmux, names the event given it, for h2t's spool", () => {
        expect(
            hook(["claude"], { TMUX: "/tmp/s,1,0", H2T_EVENT: "PreToolUse" })
                .log,
        ).toBe('h2t hook claude PreToolUse|{"hook_event_name":"SessionStart"}');
    });

    it("under tmux, runs the h2t that $H2T_BIN names", () => {
        const other = join(root, "other-h2t");
        standIn(other, "other");
        expect(
            hook(["codex"], { TMUX: "/tmp/s,1,0", H2T_BIN: other }).log,
        ).toBe('other hook codex|{"hook_event_name":"SessionStart"}');
    });

    it("under tmux without h2t installed, does nothing", () => {
        rmSync(join(root, "home", ".local", "bin", "h2t"));
        expect(hook(["codex", "session"], { TMUX: "/tmp/s,1,0" })).toEqual({
            code: 0,
            log: "",
        });
    });

    it("under neither, does nothing", () => {
        expect(hook(["claude", "session"], {})).toEqual({ code: 0, log: "" });
    });
});
