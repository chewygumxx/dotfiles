// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/tmux/config.test.mts
//
//

// tmux.conf and its settings: that they load cleanly, reload without
// change, and set what herdr's general settings set.

import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { conf, dir, Server, sandbox, until } from "./harness.mts";

sandbox();

describe("tmux.conf", () => {
    it("loads with no error", () => {
        const server = new Server(dir("work"), "/dev/null");
        const result = server.tmux("source-file", conf);
        expect(result.err).toBe("");
        expect(result.code).toBe(0);
    });

    it("AT-CFG-02: reloads twice and changes nothing", () => {
        const server = new Server(dir("work"));
        const first = server.snapshot();
        server.ok("source-file", conf);
        server.ok("source-file", conf);
        expect(server.snapshot()).toBe(first);
    });

    it("records where it was read from, for reloading and editing", () => {
        const server = new Server(dir("work"));
        expect(server.ok("show-options", "-gv", "@tmux_conf")).toBe(conf);
    });

    it("opens windows at 76x40 while no client sizes them", () => {
        const server = new Server(dir("work"));
        expect(server.get("main:", "#{window_width}x#{window_height}")).toBe(
            "76x40",
        );
    });

    it("counts windows and panes from 1", () => {
        const server = new Server(dir("work"));
        expect(server.get("main:", "#{window_index}.#{pane_index}")).toBe(
            "1.1",
        );
    });

    it("starts each pane's shell at level 1, however nested the server's", () => {
        const server = new Server(dir("work"));
        server.ok("set-environment", "-g", "SHLVL", "3");
        server.ok("source-file", conf);
        expect(server.tmux("show-environment", "-g", "SHLVL").err).toBe(
            "unknown variable: SHLVL",
        );
    });

    it("keeps 50,000 lines of history and copies with vi keys", () => {
        const server = new Server(dir("work"));
        expect(server.ok("show-options", "-gv", "history-limit")).toBe("50000");
        expect(server.ok("show-options", "-gwv", "mode-keys")).toBe("vi");
    });

    it("passes focus, the clipboard and extended keys through", () => {
        const server = new Server(dir("work"));
        expect(server.ok("show-options", "-sv", "focus-events")).toBe("on");
        expect(server.ok("show-options", "-sv", "set-clipboard")).toBe("on");
        expect(server.ok("show-options", "-sv", "extended-keys")).toBe("on");
        const features = server.ok("show-options", "-sv", "terminal-features");
        expect(features).toContain("wezterm*:RGB:clipboard");
        expect(features).toContain("xterm-256color:RGB:clipboard");
    });

    it("shows the status line at the bottom and titles on pane borders", () => {
        const server = new Server(dir("work"));
        expect(server.ok("show-options", "-gv", "status-position")).toBe(
            "bottom",
        );
        expect(server.ok("show-options", "-gwv", "pane-border-status")).toBe(
            "top",
        );
    });

    it("AT-UI-01: shows an agent's name on its border, marked while ambiguous", () => {
        const server = new Server(dir("work"));
        const border = () =>
            server.get("main:", "#{T:pane-border-format}").trim();
        server.ok("set-option", "-p", "-t", "main:", "@h2t_name", "planner");
        expect(border()).toBe("1 #[bold]planner#[nobold]");
        server.ok("set-option", "-p", "-t", "main:", "@h2t_ambiguous", "1");
        expect(border()).toBe(
            "1 #[reverse]!!#[noreverse] #[bold]planner#[nobold]",
        );
    });

    it("AT-UI-02: shows an agent's state, and what a blocked one waits on", () => {
        const server = new Server(dir("work"));
        const border = () =>
            server.get("main:", "#{T:pane-border-format}").trim();
        server.ok("set-option", "-p", "-t", "main:", "@h2t_name", "planner");
        server.ok("set-option", "-p", "-t", "main:", "@h2t_state", "ready");
        expect(border()).toBe("1 #[bold]planner#[nobold] #[dim]ready#[nodim]");
        server.ok("set-option", "-p", "-t", "main:", "@h2t_state", "blocked");
        server.ok("set-option", "-p", "-t", "main:", "@h2t_waits", "plan");
        expect(border()).toBe(
            "1 #[bold]planner#[nobold] #[dim]blocked:plan#[nodim]",
        );
    });

    it("reports a pane that exited to h2t", async () => {
        const server = new Server(dir("work"));
        const bin = dir("bin");
        const log = join(bin, "log");
        writeFileSync(
            join(bin, "h2t"),
            `#!/bin/sh\nprintf '%s\\n' "$*" >> ${log}\n`,
            { mode: 0o755 },
        );
        server.ok(
            "set-environment",
            "-g",
            "PATH",
            `${bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
        );
        const pane = server.ok(
            "new-window",
            "-d",
            "-P",
            "-F",
            "#{pane_id}",
            "exit 0",
        );
        await until(
            () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
            (text) => text.includes("tmux-event"),
        );
        const calls = readFileSync(log, "utf8").trim().split("\n");
        expect(calls.filter((call) => call.startsWith("tmux-event"))).toEqual([
            `tmux-event pane-exited ${server.socket} ${pane}`,
        ]);
        // Its window's closing changed the topology: a checkpoint is due.
        expect(calls).toContain(
            `checkpoint --debounce 10 --socket ${server.socket}`,
        );
    });

    it("binds the agent views, the agent keys and the status summary", () => {
        const server = new Server(dir("work"));
        const key = (table: string, key: string) =>
            server.ok("list-keys", "-T", table, key);
        expect(key("prefix", "g")).toContain("h2t pick");
        expect(key("prefix", "A")).toContain("--attention");
        expect(key("prefix", "a")).toContain("h2t agents --profile");
        expect(key("root", "C-M-S-Left")).toContain("--previous");
        expect(key("root", "C-M-S-Right")).toContain("--next");
        expect(key("root", "C-M-5")).toContain("--number 5");
        expect(key("root", "C-M-Enter")).toContain("--attention");
        expect(server.ok("show-options", "-gv", "status-right")).toContain(
            "#(h2t status)",
        );
        // Focus runs h2t only where a pane shows attention.
        expect(server.ok("show-hooks", "-g", "pane-focus-in")).toContain(
            "#{@h2t_attention}",
        );
    });

    it("gives the picker its client and server, expanded", async () => {
        const server = new Server(dir("work"));
        const bin = dir("bin");
        const log = join(bin, "log");
        writeFileSync(
            join(bin, "h2t"),
            `#!/bin/sh\nprintf '%s\\n' "$*" >> ${log}\n`,
            { mode: 0o755 },
        );
        server.ok(
            "set-environment",
            "-g",
            "PATH",
            `${bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
        );
        const client = await server.attach();
        await client.press("g");
        await until(
            () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
            (text) => text.includes("pick"),
        );
        expect(readFileSync(log, "utf8")).toContain(
            `pick --client ${client.name} --socket ${server.socket}`,
        );
    });

    it("titles a pane by its command until its program names it", () => {
        const server = new Server(dir("work"));
        const border = "#{T:pane-border-format}";
        expect(server.get("main:", border).trim()).toBe("1 sh");
        server.ok("select-pane", "-t", "main:", "-T", "build");
        expect(server.get("main:", border).trim()).toBe("1 build");
    });
});
