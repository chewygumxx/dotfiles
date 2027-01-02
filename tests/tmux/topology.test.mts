// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/tmux/topology.test.mts
//
//

// The topology the migration builds on (SES-01), under this configuration:
// windows and panes move and link between sessions keeping their
// processes and identifiers, and a window's last link is never lost by
// accident.

import { describe, expect, it } from "bun:test";
import { dir, Server, sandbox } from "./harness.mts";

sandbox();

// A window's panes, as identifier and process.
const processes = (server: Server, window: string) =>
    server.lines("list-panes", "-t", window, "-F", "#{pane_id} #{pane_pid}");

describe("topology", () => {
    it("AT-TOP-03: a window moves between sessions with its processes, layout and panes", () => {
        const server = new Server(dir("work"));
        server.ok("new-session", "-d", "-s", "other");
        server.ok("split-window", "-t", "main:", "-h");
        const window = server.get("main:", "#{window_id}");
        const before = processes(server, window);
        const layout = server.get(window, "#{window_layout}");
        server.ok("move-window", "-s", window, "-t", "other:");
        expect(server.get(window, "#{session_name}")).toBe("other");
        expect(processes(server, window)).toEqual(before);
        expect(server.get(window, "#{window_layout}")).toBe(layout);
    });

    it("AT-TOP-04: a pane moves between windows with its process and identifier", () => {
        const server = new Server(dir("work"));
        const pane = server.get("main:", "#{pane_id} #{pane_pid}");
        const [id] = pane.split(" ");
        server.ok("new-window", "-t", "main:");
        const window = server.get("main:2", "#{window_id}");
        server.ok("move-pane", "-s", id, "-t", window);
        expect(server.get(id, "#{window_id} #{pane_id} #{pane_pid}")).toBe(
            `${window} ${pane}`,
        );
    });

    it("AT-TOP-05: a linked window is the same window from both sessions", () => {
        const server = new Server(dir("work"));
        server.ok("new-session", "-d", "-s", "other");
        const window = server.get("main:", "#{window_id}");
        server.ok("link-window", "-s", window, "-t", "other:");
        const linked = server.lines(
            "list-windows",
            "-a",
            "-F",
            "#{session_name} #{window_id}",
        );
        expect(linked).toContain(`main ${window}`);
        expect(linked).toContain(`other ${window}`);
        expect(server.get(window, "#{window_linked}")).toBe("1");
    });

    it("AT-TOP-12: a session needs no repository", () => {
        const plain = dir("plain");
        const server = new Server(dir("work"));
        server.ok("new-session", "-d", "-s", "scratch", "-c", plain);
        expect(server.get("scratch:", "#{pane_current_path}")).toBe(plain);
    });

    it("AT-TOP-13: a task session is composed of linked windows, not copies", () => {
        const server = new Server(dir("work"));
        server.ok("new-window", "-t", "main:");
        const [first, second] = server.lines(
            "list-windows",
            "-t",
            "main",
            "-F",
            "#{window_id}",
        );
        server.ok("new-session", "-d", "-s", "task");
        const scratch = server.get("task:", "#{window_id}");
        server.ok("link-window", "-s", first, "-t", "task:");
        server.ok("link-window", "-s", second, "-t", "task:");
        server.ok("kill-window", "-t", scratch);
        expect(
            server
                .lines("list-windows", "-t", "task", "-F", "#{window_id}")
                .sort(),
        ).toEqual([first, second].sort());
        expect(
            server.lines("list-windows", "-a", "-F", "#{window_id}").length,
        ).toBe(4);
        expect(
            new Set(server.lines("list-panes", "-a", "-F", "#{pane_id}")).size,
        ).toBe(2);
    });

    it("AT-TOP-14: a window's last link is not unlinked unless asked", () => {
        const server = new Server(dir("work"));
        server.ok("new-window", "-t", "main:");
        const window = server.get("main:2", "#{window_id}");
        expect(server.tmux("unlink-window", "-t", window).code).not.toBe(0);
        expect(server.lines("list-windows", "-t", "main")).toHaveLength(2);
        server.ok("unlink-window", "-k", "-t", window);
        expect(server.lines("list-windows", "-t", "main")).toHaveLength(1);
    });
});
